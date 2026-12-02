// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";

import {LocalL2Registry} from "../script/mocks/LocalL2Registry.sol";
import {MockProcessor, MockTransistors} from "../script/mocks/MockTapeOut.sol";
import {TapeIDPackageCheckout} from "../src/TapeIDPackageCheckout.sol";
import {TapeIDRegistrar} from "../src/TapeIDRegistrar.sol";

contract MockUSDT {
    string public name = "Mock USDT";
    uint8 public decimals = 18;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        require(allowance[from][msg.sender] >= amount, "allowance");
        require(balanceOf[from] >= amount, "balance");
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        require(balanceOf[msg.sender] >= amount, "balance");
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        return true;
    }
}

contract TapeIDPackageCheckoutTest is Test {
    bytes32 private constant REGISTER_TYPEHASH =
        keccak256("Register(string label,address owner,uint256 deadline)");
    bytes32 private constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");

    uint256 private constant BUYER_KEY = 0xA11CE;
    uint256 private constant QUOTE_KEY = 0xB0B;
    address private buyer;

    LocalL2Registry private registry;
    TapeIDRegistrar private registrar;
    MockTransistors private transistors;
    MockProcessor private processor;
    MockUSDT private usdt;
    MockUSDT private bem;
    TapeIDPackageCheckout private checkout;

    function setUp() public {
        buyer = vm.addr(BUYER_KEY);
        bytes32 baseNode = keccak256(abi.encodePacked(keccak256("eth"), keccak256("tape")));
        registry = new LocalL2Registry(baseNode);
        registrar = new TapeIDRegistrar(address(registry), "TapeID", "1", address(this), 3);
        registry.addRegistrar(address(registrar));

        bem = new MockUSDT();
        transistors = new MockTransistors(address(bem));
        processor = new MockProcessor(transistors);
        transistors.setProcessor(address(processor));
        usdt = new MockUSDT();
        checkout = new TapeIDPackageCheckout(
            address(registrar),
            address(processor),
            vm.addr(QUOTE_KEY),
            address(bem),
            address(this)
        );
        registrar.setRelayer(address(checkout), true);

        usdt.mint(buyer, 100 ether);
        vm.prank(buyer);
        usdt.approve(address(checkout), type(uint256).max);
        bem.mint(address(this), 100 ether);
        bem.approve(address(checkout), type(uint256).max);
        checkout.fundReserve(20 ether);
        vm.deal(buyer, 10 ether);
    }

    function _registerSignature(string memory label, uint256 deadline) private view returns (bytes memory) {
        bytes32 domain = keccak256(
            abi.encode(
                DOMAIN_TYPEHASH,
                keccak256("TapeID"),
                keccak256("1"),
                block.chainid,
                address(registrar)
            )
        );
        bytes32 structHash = keccak256(
            abi.encode(REGISTER_TYPEHASH, keccak256(bytes(label)), buyer, deadline)
        );
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(
            BUYER_KEY,
            keccak256(abi.encodePacked("\x19\x01", domain, structHash))
        );
        return abi.encodePacked(r, s, v);
    }

    function _circuits()
        private
        pure
        returns (TapeIDPackageCheckout.CircuitInput[] memory circuits)
    {
        circuits = new TapeIDPackageCheckout.CircuitInput[](2);
        circuits[0] = TapeIDPackageCheckout.CircuitInput({
            netlist: hex"00000002000002",
            nIn: 1,
            nOut: 1
        });
        circuits[1] = TapeIDPackageCheckout.CircuitInput({
            netlist: hex"00000002000002",
            nIn: 1,
            nOut: 1
        });
    }

    function _order(
        string memory label,
        TapeIDPackageCheckout.CircuitInput[] memory circuits,
        uint256 paymentAmount
    ) private view returns (TapeIDPackageCheckout.PackageOrder memory order) {
        order = TapeIDPackageCheckout.PackageOrder({
            buyer: buyer,
            label: label,
            paymentToken: address(usdt),
            treasury: address(0xCAFE),
            paymentAmount: paymentAmount,
            circuitsHash: checkout.circuitsHash(circuits),
            deadline: block.timestamp + 10 minutes
        });
    }

    function _signOrder(
        TapeIDPackageCheckout.PackageOrder memory order
    ) private view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(QUOTE_KEY, checkout.orderHash(order));
        return abi.encodePacked(r, s, v);
    }

    function testPurchase_MintsNameAndEveryCircuitInOneTransaction() public {
        string memory label = "atlas";
        TapeIDPackageCheckout.CircuitInput[] memory circuits = _circuits();
        TapeIDPackageCheckout.PackageOrder memory order = _order(label, circuits, 29 ether);
        uint256 registerDeadline = block.timestamp + 10 minutes;
        bytes memory registerSignature = _registerSignature(label, registerDeadline);
        bytes memory quoteSignature = _signOrder(order);

        uint256 reserveBefore = checkout.reserveBalance();
        uint256 nativeCost = 2 * processor.TAPEOUT_FEE();
        vm.prank(buyer);
        (bytes32 node, uint256[] memory ids) = checkout.purchase{value: nativeCost}(
            order,
            registerDeadline,
            registerSignature,
            quoteSignature,
            circuits
        );

        assertEq(registry.owner(node), buyer, "name owner");
        assertEq(ids.length, 2, "circuit count");
        assertEq(processor.ownerOf(ids[0]), buyer, "circuit 0");
        assertEq(processor.ownerOf(ids[1]), buyer, "circuit 1");
        assertEq(usdt.balanceOf(address(0xCAFE)), 29 ether, "platform payment");
        assertEq(
            reserveBefore - checkout.reserveBalance(),
            2 * transistors.mintPrice() + transistors.protocolFee(),
            "BEM reserve spent"
        );
        assertEq(address(checkout).balance, 0, "checkout keeps nothing");
    }

    function testPurchase_NativePaymentNeedsNoTokenApproval() public {
        string memory label = "atlas";
        TapeIDPackageCheckout.CircuitInput[] memory circuits = _circuits();
        TapeIDPackageCheckout.PackageOrder memory order = _order(label, circuits, 0.005 ether);
        order.paymentToken = address(0);
        uint256 registerDeadline = block.timestamp + 10 minutes;
        bytes memory registerSignature = _registerSignature(label, registerDeadline);
        bytes memory quoteSignature = _signOrder(order);

        uint256 nativeCost = 2 * processor.TAPEOUT_FEE();
        uint256 treasuryBefore = address(0xCAFE).balance;
        uint256 tokenBefore = usdt.balanceOf(buyer);

        vm.prank(buyer);
        (bytes32 node, uint256[] memory ids) = checkout.purchase{value: nativeCost + 0.005 ether}(
            order,
            registerDeadline,
            registerSignature,
            quoteSignature,
            circuits
        );

        assertEq(registry.owner(node), buyer, "name owner");
        assertEq(processor.ownerOf(ids[0]), buyer, "circuit 0 owner");
        assertEq(address(0xCAFE).balance - treasuryBefore, 0.005 ether, "native platform payment");
        assertEq(usdt.balanceOf(buyer), tokenBefore, "no ERC-20 moved");
        assertEq(address(checkout).balance, 0, "checkout keeps nothing");
    }

    function testPurchase_RollsBackEverythingWhenTheNameBelongsToAnotherWallet() public {
        string memory label = "atlas";
        TapeIDPackageCheckout.CircuitInput[] memory circuits = _circuits();
        TapeIDPackageCheckout.PackageOrder memory order = _order(label, circuits, 29 ether);
        uint256 registerDeadline = block.timestamp + 10 minutes;
        bytes memory registerSignature = _registerSignature(label, registerDeadline);
        bytes memory quoteSignature = _signOrder(order);
        uint256 nativeCost = 2 * processor.TAPEOUT_FEE();

        vm.prank(buyer);
        (bytes32 node, ) = checkout.purchase{value: nativeCost}(
            order,
            registerDeadline,
            registerSignature,
            quoteSignature,
            circuits
        );

        uint256 attackerKey = 0xC0FFEE;
        address attacker = vm.addr(attackerKey);
        TapeIDPackageCheckout.PackageOrder memory attack = _order(label, circuits, 0);
        attack.buyer = attacker;
        attack.paymentToken = address(0);
        bytes memory attackQuoteSignature = _signOrder(attack);
        vm.deal(attacker, 1 ether);
        vm.prank(attacker);
        vm.expectRevert(TapeIDPackageCheckout.NameOwnedByAnotherWallet.selector);
        checkout.purchase{value: nativeCost}(attack, registerDeadline, "", attackQuoteSignature, circuits);
        assertEq(registry.owner(node), buyer);
        assertEq(processor.nextId(), 3, "no half-built second package");
    }

    function testPurchase_RejectsAChangedCircuitList() public {
        TapeIDPackageCheckout.CircuitInput[] memory circuits = _circuits();
        TapeIDPackageCheckout.PackageOrder memory order = _order("atlas", circuits, 29 ether);
        bytes memory quoteSignature = _signOrder(order);
        uint256 registerDeadline = block.timestamp + 10 minutes;
        bytes memory registerSignature = _registerSignature("atlas", registerDeadline);

        circuits[0].nIn = 2;
        vm.prank(buyer);
        vm.expectRevert(TapeIDPackageCheckout.BadOrder.selector);
        checkout.purchase{value: 1 ether}(
            order,
            registerDeadline,
            registerSignature,
            quoteSignature,
            circuits
        );
    }

    function testPurchase_AddsACircuitToAnExistingNameOwnedByBuyer() public {
        TapeIDPackageCheckout.CircuitInput[] memory circuits = _circuits();
        TapeIDPackageCheckout.PackageOrder memory firstOrder = _order("atlas", circuits, 0);
        firstOrder.paymentToken = address(0);
        bytes memory registerSignature = _registerSignature("atlas", block.timestamp + 10 minutes);
        bytes memory firstQuoteSignature = _signOrder(firstOrder);
        uint256 nativeCost = 2 * processor.TAPEOUT_FEE();
        vm.prank(buyer);
        checkout.purchase{value: nativeCost}(
            firstOrder,
            block.timestamp + 10 minutes,
            registerSignature,
            firstQuoteSignature,
            circuits
        );

        TapeIDPackageCheckout.PackageOrder memory upgrade = _order("atlas", circuits, 0);
        upgrade.paymentToken = address(0);
        upgrade.deadline = block.timestamp + 20 minutes;
        bytes memory upgradeQuoteSignature = _signOrder(upgrade);
        vm.prank(buyer);
        (, uint256[] memory ids) = checkout.purchase{value: nativeCost}(
            upgrade,
            block.timestamp + 20 minutes,
            "",
            upgradeQuoteSignature,
            circuits
        );
        assertEq(ids.length, 2, "new circuits");
        assertEq(processor.ownerOf(ids[0]), buyer);
        assertEq(processor.ownerOf(ids[1]), buyer);
    }

    function testPurchase_FailsClosedWhenTheBemReserveIsEmpty() public {
        TapeIDPackageCheckout.CircuitInput[] memory circuits = _circuits();
        TapeIDPackageCheckout.PackageOrder memory order = _order("atlas", circuits, 0);
        order.paymentToken = address(0);
        bytes memory quoteSignature = _signOrder(order);
        uint256 registerDeadline = block.timestamp + 10 minutes;
        bytes memory registerSignature = _registerSignature("atlas", registerDeadline);

        checkout.withdrawReserve(address(this), checkout.reserveBalance());
        uint256 nativeCost = 2 * processor.TAPEOUT_FEE();
        vm.prank(buyer);
        vm.expectRevert(TapeIDPackageCheckout.ReserveTooLow.selector);
        checkout.purchase{value: nativeCost}(
            order,
            registerDeadline,
            registerSignature,
            quoteSignature,
            circuits
        );
    }
}
