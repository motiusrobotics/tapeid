// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface ITapeIDRegistrarForCheckout {
    function register(
        string calldata label,
        address beneficiary,
        uint256 deadline,
        bytes calldata signature
    ) external returns (bytes32 node);
    function registry() external view returns (address);
    function baseNode() external view returns (bytes32);
}

interface INameRegistryForCheckout {
    function owner(bytes32 node) external view returns (address);
    function makeNode(bytes32 parentNode, string calldata label) external pure returns (bytes32);
}

interface ITapeOutProcessorForCheckout {
    function tapeout(bytes calldata nl, uint32 nIn, uint32 nOut) external payable returns (uint256 id);
    function transistors() external view returns (address);
    function TAPEOUT_FEE() external view returns (uint256);
    function transferFrom(address from, address to, uint256 tokenId) external;
}

interface ITransistorsForCheckout {
    function mint(uint256 id, uint256 amount) external;
    function mintPrice() external view returns (uint256);
    function protocolFee() external view returns (uint256);
}

interface IERC20ForCheckout {
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function transfer(address to, uint256 amount) external returns (bool);
    function approve(address spender, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
}

/**
 * @title TapeIDPackageCheckout
 * @notice One atomic transaction for a free TapeID name plus one or more
 *         TapeOut circuits.
 *
 * The buyer signs the registrar's existing Register typed data and separately
 * receives a short-lived package quote signed by TapeID. The quote binds the
 * buyer, label, payment token, treasury, platform payment and exact circuit
 * bytes. The contract then:
 *
 *   1. takes the disclosed platform payment in native coin (or ERC-20 for
 *      backwards compatibility);
 *   2. buys all NAND in one call from TapeID's pre-funded BEM reserve;
 *   3. taped out every circuit;
 *   4. transfers every circuit NFT to the buyer;
 *   5. registers the name to the same buyer.
 *
 * Any revert rolls back every step. The contract holds only a BEM reserve that
 * lets buyers pay the published package price without acquiring BEM themselves.
 *
 * The registrar must add this contract as a relayer. The circuit fees are paid
 * in the chain's native token. A zero `paymentToken` means the platform price
 * is also paid natively, so the wallet needs no ERC-20 approval. If
 * `paymentAmount` is zero, `paymentToken` and `treasury` may be zero.
 */
contract TapeIDPackageCheckout {
    error Unauthorized();
    error BadOrder();
    error Expired();
    error WrongValue();
    error PaymentFailed();
    error RefundFailed();
    error EmptyPackage();
    error TooManyCircuits();
    error ReserveTooLow();
    error ReserveTransferFailed();
    error NameOwnedByAnotherWallet();

    struct CircuitInput {
        bytes netlist;
        uint32 nIn;
        uint32 nOut;
    }

    struct PackageOrder {
        address buyer;
        string label;
        address paymentToken;
        address treasury;
        uint256 paymentAmount;
        bytes32 circuitsHash;
        uint256 deadline;
    }

    bytes32 private constant ORDER_TYPEHASH =
        keccak256(
            "PackageOrder(address buyer,string label,address paymentToken,address treasury,uint256 paymentAmount,bytes32 circuitsHash,uint256 deadline)"
        );
    bytes32 private constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 private constant DOMAIN_NAME_HASH = keccak256("TapeIDPackageCheckout");
    bytes32 private constant DOMAIN_VERSION_HASH = keccak256("1");
    uint256 private constant MAX_CIRCUITS = 8;
    uint256 private constant SECP256K1N_DIV_2 =
        0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;

    ITapeIDRegistrarForCheckout public immutable registrar;
    ITapeOutProcessorForCheckout public immutable processor;
    address public immutable quoteSigner;
    IERC20ForCheckout public immutable bem;
    address public immutable reserveAdmin;

    event PackageMinted(
        address indexed buyer,
        bytes32 indexed node,
        string label,
        uint256[] circuitIds,
        uint256 paymentAmount
    );
    event ReserveFunded(address indexed from, uint256 amount);
    event ReserveWithdrawn(address indexed to, uint256 amount);

    bool private entered;

    modifier nonReentrant() {
        if (entered) revert BadOrder();
        entered = true;
        _;
        entered = false;
    }

    constructor(
        address registrar_,
        address processor_,
        address quoteSigner_,
        address bem_,
        address reserveAdmin_
    ) {
        if (
            registrar_ == address(0) ||
            processor_ == address(0) ||
            quoteSigner_ == address(0) ||
            bem_ == address(0) ||
            reserveAdmin_ == address(0)
        ) {
            revert BadOrder();
        }
        registrar = ITapeIDRegistrarForCheckout(registrar_);
        processor = ITapeOutProcessorForCheckout(processor_);
        quoteSigner = quoteSigner_;
        bem = IERC20ForCheckout(bem_);
        reserveAdmin = reserveAdmin_;
    }

    function circuitsHash(CircuitInput[] calldata circuits) public pure returns (bytes32) {
        return keccak256(abi.encode(circuits));
    }

    function orderHash(PackageOrder calldata order) public view returns (bytes32) {
        bytes32 domain = keccak256(
            abi.encode(DOMAIN_TYPEHASH, DOMAIN_NAME_HASH, DOMAIN_VERSION_HASH, block.chainid, address(this))
        );
        bytes32 structHash = keccak256(
            abi.encode(
                ORDER_TYPEHASH,
                order.buyer,
                keccak256(bytes(order.label)),
                order.paymentToken,
                order.treasury,
                order.paymentAmount,
                order.circuitsHash,
                order.deadline
            )
        );
        return keccak256(abi.encodePacked("\x19\x01", domain, structHash));
    }

    function quoteDigest(PackageOrder calldata order) external view returns (bytes32) {
        return orderHash(order);
    }

    function purchase(
        PackageOrder calldata order,
        uint256 registerDeadline,
        bytes calldata registerSignature,
        bytes calldata quoteSignature,
        CircuitInput[] calldata circuits
    ) external payable nonReentrant returns (bytes32 node, uint256[] memory circuitIds) {
        if (order.buyer != msg.sender) revert Unauthorized();
        if (block.timestamp > order.deadline) revert Expired();
        if (circuits.length == 0) revert EmptyPackage();
        if (circuits.length > MAX_CIRCUITS) revert TooManyCircuits();
        if (circuitsHash(circuits) != order.circuitsHash) revert BadOrder();
        if (_recover(orderHash(order), quoteSignature) != quoteSigner) revert Unauthorized();

        uint256 nativePlatformPayment;
        if (order.paymentAmount > 0) {
            if (order.treasury == address(0)) revert BadOrder();
            if (order.paymentToken == address(0)) {
                nativePlatformPayment = order.paymentAmount;
            } else {
                bool paid = IERC20ForCheckout(order.paymentToken).transferFrom(
                    msg.sender,
                    order.treasury,
                    order.paymentAmount
                );
                if (!paid) revert PaymentFailed();
            }
        }

        address transistors = processor.transistors();
        uint256 mintPrice = ITransistorsForCheckout(transistors).mintPrice();
        uint256 protocolFee = ITransistorsForCheckout(transistors).protocolFee();
        uint256 tapeoutFee = processor.TAPEOUT_FEE();
        uint256 totalGates;
        for (uint256 i = 0; i < circuits.length; i++) {
            if (circuits[i].netlist.length == 0 || circuits[i].netlist.length % 7 != 0) {
                revert BadOrder();
            }
            totalGates += circuits[i].netlist.length / 7;
        }

        uint256 tokenCost = totalGates * mintPrice + protocolFee;
        if (bem.balanceOf(address(this)) < tokenCost) revert ReserveTooLow();

        uint256 requiredNative = circuits.length * tapeoutFee + nativePlatformPayment;
        if (msg.value < requiredNative) revert WrongValue();

        if (!bem.approve(transistors, tokenCost)) revert ReserveTransferFailed();
        ITransistorsForCheckout(transistors).mint(0, totalGates);

        circuitIds = new uint256[](circuits.length);
        for (uint256 i = 0; i < circuits.length; i++) {
            uint256 id = processor.tapeout{value: tapeoutFee}(
                circuits[i].netlist,
                circuits[i].nIn,
                circuits[i].nOut
            );
            circuitIds[i] = id;
            processor.transferFrom(address(this), msg.sender, id);
        }

        address nameRegistry = registrar.registry();
        bytes32 expectedNode = INameRegistryForCheckout(nameRegistry).makeNode(
            registrar.baseNode(),
            order.label
        );
        address currentOwner = INameRegistryForCheckout(nameRegistry).owner(expectedNode);
        if (currentOwner == address(0)) {
            node = registrar.register(order.label, msg.sender, registerDeadline, registerSignature);
        } else {
            if (currentOwner != msg.sender) revert NameOwnedByAnotherWallet();
            node = expectedNode;
        }

        if (nativePlatformPayment > 0) {
            (bool paidTreasury, ) = payable(order.treasury).call{value: nativePlatformPayment}("");
            if (!paidTreasury) revert PaymentFailed();
        }

        uint256 refund = msg.value - requiredNative;
        if (refund > 0) {
            (bool sent, ) = payable(msg.sender).call{value: refund}("");
            if (!sent) revert RefundFailed();
        }

        emit PackageMinted(msg.sender, node, order.label, circuitIds, order.paymentAmount);
    }

    /** Anyone may top up the BEM reserve; only the admin may withdraw it. */
    function fundReserve(uint256 amount) external {
        if (amount == 0) revert BadOrder();
        if (!bem.transferFrom(msg.sender, address(this), amount)) revert ReserveTransferFailed();
        emit ReserveFunded(msg.sender, amount);
    }

    function withdrawReserve(address to, uint256 amount) external {
        if (msg.sender != reserveAdmin || to == address(0)) revert Unauthorized();
        if (!bem.transfer(to, amount)) revert ReserveTransferFailed();
        emit ReserveWithdrawn(to, amount);
    }

    function reserveBalance() external view returns (uint256) {
        return bem.balanceOf(address(this));
    }

    function _recover(bytes32 digest, bytes calldata signature) private pure returns (address) {
        if (signature.length != 65) return address(0);
        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly {
            r := calldataload(signature.offset)
            s := calldataload(add(signature.offset, 32))
            v := byte(0, calldataload(add(signature.offset, 64)))
        }
        if (v < 27) v += 27;
        if (v != 27 && v != 28) return address(0);
        if (uint256(s) > SECP256K1N_DIV_2) return address(0);
        return ecrecover(digest, v, r, s);
    }
}
