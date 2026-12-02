// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";

import {TapeIDPackageMarket} from "../src/TapeIDPackageMarket.sol";

contract MockNFTForMarket {
    mapping(uint256 => address) public ownerOf;
    mapping(address => mapping(address => bool)) public isApprovedForAll;
    mapping(uint256 => mapping(uint256 => bytes)) public addr;

    function mint(address owner, uint256 id) external {
        ownerOf[id] = owner;
    }

    function setApprovalForAll(address operator, bool approved) external {
        isApprovedForAll[msg.sender][operator] = approved;
    }

    function transferFrom(address from, address to, uint256 id) external {
        require(ownerOf[id] == from, "owner");
        require(msg.sender == from || isApprovedForAll[from][msg.sender], "approval");
        ownerOf[id] = to;
    }

    function setAddr(bytes32 node, uint256 coinType, bytes calldata value) external {
        addr[uint256(node)][coinType] = value;
    }
}

contract MockTokenForMarket {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external {
        allowance[msg.sender][spender] = amount;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        require(balanceOf[from] >= amount && allowance[from][msg.sender] >= amount, "balance");
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        return true;
    }
}

contract TapeIDPackageMarketTest is Test {
    address seller = address(0xA11CE);
    address buyer = address(0xB0B);
    address feeVault = address(0xFEE);
    address unaffected = address(0xCAFE);

    MockNFTForMarket nameRegistry;
    MockNFTForMarket circuitProcessor;
    MockTokenForMarket usdt;
    TapeIDPackageMarket market;

    function setUp() public {
        nameRegistry = new MockNFTForMarket();
        circuitProcessor = new MockNFTForMarket();
        usdt = new MockTokenForMarket();
        market = new TapeIDPackageMarket(feeVault, 300);

        nameRegistry.mint(seller, 1001);
        circuitProcessor.mint(seller, 7);
        circuitProcessor.mint(seller, 8);
        vm.prank(seller);
        nameRegistry.setApprovalForAll(address(market), true);
        vm.prank(seller);
        circuitProcessor.setApprovalForAll(address(market), true);

        usdt.mint(buyer, 100 ether);
        vm.prank(buyer);
        usdt.approve(address(market), type(uint256).max);
    }

    function refs() private view returns (TapeIDPackageMarket.CircuitRef[] memory circuits) {
        circuits = new TapeIDPackageMarket.CircuitRef[](2);
        circuits[0] = TapeIDPackageMarket.CircuitRef(address(circuitProcessor), 7);
        circuits[1] = TapeIDPackageMarket.CircuitRef(address(circuitProcessor), 8);
    }

    function testBuy_MovesTheWholePackageAndPaysTheSeller() public {
        vm.prank(seller);
        uint256 id = market.listPackage(
            address(nameRegistry),
            1001,
            address(usdt),
            50 ether,
            uint64(block.timestamp + 1 days),
            refs()
        );

        vm.prank(buyer);
        market.buyPackage(id);

        assertEq(nameRegistry.ownerOf(1001), buyer);
        assertEq(
            keccak256(nameRegistry.addr(1001, 60)),
            keccak256(abi.encodePacked(buyer))
        );
        assertEq(circuitProcessor.ownerOf(7), buyer);
        assertEq(circuitProcessor.ownerOf(8), buyer);
        assertEq(usdt.balanceOf(feeVault), 1.5 ether);
        assertEq(usdt.balanceOf(seller), 48.5 ether);
    }

    function testBuy_RollsBackEverythingWhenOneApprovalIsMissing() public {
        vm.prank(seller);
        uint256 id = market.listPackage(
            address(nameRegistry),
            1001,
            address(usdt),
            50 ether,
            uint64(block.timestamp + 1 days),
            refs()
        );
        vm.prank(seller);
        circuitProcessor.setApprovalForAll(address(market), false);

        vm.prank(buyer);
        vm.expectRevert("approval");
        market.buyPackage(id);

        assertEq(nameRegistry.ownerOf(1001), seller);
        assertEq(circuitProcessor.ownerOf(7), seller);
        assertEq(circuitProcessor.ownerOf(8), seller);
        assertEq(usdt.balanceOf(buyer), 100 ether);
    }

    function testCancel_OnlySellerCanCancel() public {
        vm.prank(seller);
        uint256 id = market.listPackage(
            address(nameRegistry),
            1001,
            address(usdt),
            50 ether,
            uint64(block.timestamp + 1 days),
            refs()
        );
        vm.prank(unaffected);
        vm.expectRevert(TapeIDPackageMarket.Unauthorized.selector);
        market.cancelListing(id);
        vm.prank(seller);
        market.cancelListing(id);
        assertEq(market.getListing(id).active, false);
    }
}
