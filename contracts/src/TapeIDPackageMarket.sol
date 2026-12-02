// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC721ForPackageMarket {
    function ownerOf(uint256 tokenId) external view returns (address);
    function transferFrom(address from, address to, uint256 tokenId) external;
}

interface INameRegistryForPackageMarket is IERC721ForPackageMarket {
    function setAddr(bytes32 node, uint256 coinType, bytes calldata addressBytes) external;
}

interface IERC20ForPackageMarket {
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/**
 * @title TapeIDPackageMarket
 * @notice Atomic resale of one name and every attached circuit.
 *
 * Sellers approve this contract on the name registry and on each circuit
 * processor. A purchase moves the name and every circuit in one transaction, or
 * reverts completely. The contract never holds either the NFTs or the payment.
 *
 * The market fee is deducted from the sale price. Listings settle in an ERC-20
 * token; native currency is refused so a listing cannot accidentally trap ETH.
 */
contract TapeIDPackageMarket {
    error Unauthorized();
    error BadListing();
    error Expired();
    error WrongPayment();
    error PaymentFailed();
    error Reentrancy();
    error FeeTooHigh();

    struct CircuitRef {
        address processor;
        uint256 circuitId;
    }

    struct Listing {
        address seller;
        address nameRegistry;
        uint256 nameTokenId;
        address paymentToken;
        uint256 price;
        uint64 expiresAt;
        CircuitRef[] circuits;
        bytes32 key;
        bool active;
    }

    uint256 public constant MAX_FEE_BPS = 1_000;
    uint256 public immutable chainCoinType;
    uint256 public immutable feeBps;
    address public immutable feeRecipient;
    uint256 public nextListingId = 1;

    mapping(uint256 => Listing) private _listings;
    mapping(bytes32 => uint256) public activeListing;
    uint256 private _locked = 1;

    event PackageListed(
        uint256 indexed listingId,
        address indexed seller,
        address indexed nameRegistry,
        uint256 nameTokenId,
        address paymentToken,
        uint256 price,
        uint64 expiresAt
    );
    event PackageSold(
        uint256 indexed listingId,
        address indexed seller,
        address indexed buyer,
        uint256 price,
        uint256 fee,
        uint256 nameTokenId
    );
    event PackageCancelled(uint256 indexed listingId);

    modifier nonReentrant() {
        if (_locked != 1) revert Reentrancy();
        _locked = 2;
        _;
        _locked = 1;
    }

    constructor(address feeRecipient_, uint256 feeBps_) {
        if (feeRecipient_ == address(0) || feeBps_ > MAX_FEE_BPS) revert BadListing();
        feeRecipient = feeRecipient_;
        feeBps = feeBps_;
        chainCoinType = uint256(0x80000000) | block.chainid;
    }

    function packageKey(
        address nameRegistry,
        uint256 nameTokenId,
        CircuitRef[] calldata circuits
    ) public pure returns (bytes32) {
        return keccak256(abi.encode(nameRegistry, nameTokenId, circuits));
    }

    function listPackage(
        address nameRegistry,
        uint256 nameTokenId,
        address paymentToken,
        uint256 price,
        uint64 expiresAt,
        CircuitRef[] calldata circuits
    ) external payable returns (uint256 listingId) {
        if (
            nameRegistry == address(0) ||
            paymentToken == address(0) ||
            IERC721ForPackageMarket(nameRegistry).ownerOf(nameTokenId) != msg.sender ||
            price == 0 ||
            expiresAt <= block.timestamp
        ) revert BadListing();
        if (msg.value != 0) revert WrongPayment();

        for (uint256 i = 0; i < circuits.length; i++) {
            if (
                circuits[i].processor == address(0) ||
                IERC721ForPackageMarket(circuits[i].processor).ownerOf(circuits[i].circuitId) !=
                msg.sender
            ) revert BadListing();
        }

        bytes32 key = packageKey(nameRegistry, nameTokenId, circuits);
        if (activeListing[key] != 0) revert BadListing();

        listingId = nextListingId++;
        Listing storage listing = _listings[listingId];
        listing.seller = msg.sender;
        listing.nameRegistry = nameRegistry;
        listing.nameTokenId = nameTokenId;
        listing.paymentToken = paymentToken;
        listing.price = price;
        listing.expiresAt = expiresAt;
        listing.key = key;
        listing.active = true;
        for (uint256 i = 0; i < circuits.length; i++) {
            listing.circuits.push(circuits[i]);
        }
        activeListing[key] = listingId;

        emit PackageListed(
            listingId,
            msg.sender,
            nameRegistry,
            nameTokenId,
            paymentToken,
            price,
            expiresAt
        );
    }

    function cancelListing(uint256 listingId) external {
        Listing storage listing = _listings[listingId];
        if (!listing.active || listing.seller != msg.sender) revert Unauthorized();
        listing.active = false;
        activeListing[listing.key] = 0;
        emit PackageCancelled(listingId);
    }

    function buyPackage(uint256 listingId) external payable nonReentrant {
        Listing storage listing = _listings[listingId];
        if (!listing.active) revert BadListing();
        if (listing.expiresAt < block.timestamp) revert Expired();
        if (listing.seller == msg.sender) revert BadListing();

        uint256 fee = (listing.price * feeBps) / 10_000;
        uint256 sellerProceeds = listing.price - fee;

        if (msg.value != 0) revert WrongPayment();
        _takeToken(listing.paymentToken, msg.sender, listing.seller, sellerProceeds);
        if (fee > 0) _takeToken(listing.paymentToken, msg.sender, feeRecipient, fee);

        // Clear the listing before external NFT transfers; the nonReentrant
        // guard also blocks callback-style attempts during the transfer path.
        listing.active = false;
        activeListing[listing.key] = 0;

        IERC721ForPackageMarket(listing.nameRegistry).transferFrom(
            listing.seller,
            msg.sender,
            listing.nameTokenId
        );
        INameRegistryForPackageMarket(listing.nameRegistry).setAddr(
            bytes32(listing.nameTokenId),
            chainCoinType,
            abi.encodePacked(msg.sender)
        );
        INameRegistryForPackageMarket(listing.nameRegistry).setAddr(
            bytes32(listing.nameTokenId),
            60,
            abi.encodePacked(msg.sender)
        );
        for (uint256 i = 0; i < listing.circuits.length; i++) {
            IERC721ForPackageMarket(listing.circuits[i].processor).transferFrom(
                listing.seller,
                msg.sender,
                listing.circuits[i].circuitId
            );
        }

        emit PackageSold(
            listingId,
            listing.seller,
            msg.sender,
            listing.price,
            fee,
            listing.nameTokenId
        );
    }

    function getListing(uint256 listingId) external view returns (Listing memory) {
        return _listings[listingId];
    }

    function _takeToken(address token, address from, address to, uint256 amount) private {
        if (amount == 0) return;
        bool ok = IERC20ForPackageMarket(token).transferFrom(from, to, amount);
        if (!ok) revert PaymentFailed();
    }
}
