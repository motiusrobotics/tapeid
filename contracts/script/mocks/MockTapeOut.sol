// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// LOCAL TESTING ONLY. A stand-in for a TapeOut processor and its transistor
// contract, with the functions TapeID calls: mint / mintPrice / protocolFee /
// balanceOf on the transistors; tapeout / TAPEOUT_FEE / netlist / eval /
// ownerOf / transferFrom / transistors on the processor. It is not TapeOut's
// code and makes no claim about how TapeOut implements any of this.

interface IMockBem {
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

contract MockTransistors {
    uint256 public constant mintPrice = 0.0002 ether;
    uint256 public constant protocolFee = 0.0001 ether;
    address public processor;
    IMockBem public immutable bem;
    mapping(address => mapping(uint256 => uint256)) public balanceOf;

    constructor(address bem_) {
        require(bem_ != address(0), "bem");
        bem = IMockBem(bem_);
    }

    function setProcessor(address p) external {
        require(processor == address(0), "set");
        processor = p;
    }

    function mint(uint256 id, uint256 amount) external {
        require(bem.transferFrom(msg.sender, address(this), amount * mintPrice + protocolFee), "bem");
        balanceOf[msg.sender][id] += amount;
    }

    function burn(address from, uint256 id, uint256 amount) external {
        require(msg.sender == processor, "only processor");
        require(balanceOf[from][id] >= amount, "not enough NAND");
        balanceOf[from][id] -= amount;
    }
}

contract MockProcessor {
    event Transfer(address indexed from, address indexed to, uint256 indexed tokenId);

    uint256 public constant TAPEOUT_FEE = 0.0002 ether;
    MockTransistors public immutable transistorsContract;
    uint256 public nextId = 1;
    mapping(uint256 => bytes) internal nets;
    mapping(uint256 => uint32) internal ins;
    mapping(uint256 => uint32) internal outs;
    mapping(uint256 => address) public ownerOf;
    mapping(address => mapping(address => bool)) public isApprovedForAll;

    constructor(MockTransistors t) {
        transistorsContract = t;
    }

    function transistors() external view returns (address) {
        return address(transistorsContract);
    }

    function tapeout(bytes calldata nl, uint32 nIn, uint32 nOut) external payable returns (uint256 id) {
        require(msg.value == TAPEOUT_FEE, "fee");
        require(nl.length > 0 && nl.length % 7 == 0, "bytes");
        transistorsContract.burn(msg.sender, 0, nl.length / 7);
        id = nextId++;
        nets[id] = nl;
        ins[id] = nIn;
        outs[id] = nOut;
        ownerOf[id] = msg.sender;
        emit Transfer(address(0), msg.sender, id);
    }

    function netlist(uint256 id) external view returns (bytes memory) {
        return nets[id];
    }

    function setApprovalForAll(address operator, bool approved) external {
        isApprovedForAll[msg.sender][operator] = approved;
    }

    function transferFrom(address from, address to, uint256 id) external {
        require(ownerOf[id] == from, "not owner");
        require(msg.sender == from || isApprovedForAll[from][msg.sender], "not approved");
        ownerOf[id] = to;
        emit Transfer(from, to, id);
    }

    function eval(uint256 id, bytes calldata input) external view returns (bytes memory out) {
        bytes memory nl = nets[id];
        uint256 nIn = ins[id];
        uint256 gates = nl.length / 7;
        uint8[] memory sig = new uint8[](2 + nIn + gates);
        sig[1] = 1;
        for (uint256 i = 0; i < nIn; i++) sig[2 + i] = uint8(input[i / 8] >> (i % 8)) & 1;
        for (uint256 g = 0; g < gates; g++) {
            uint256 o = g * 7;
            uint256 a = (uint256(uint8(nl[o + 1])) << 16) | (uint256(uint8(nl[o + 2])) << 8) | uint8(nl[o + 3]);
            uint256 b = (uint256(uint8(nl[o + 4])) << 16) | (uint256(uint8(nl[o + 5])) << 8) | uint8(nl[o + 6]);
            sig[2 + nIn + g] = (sig[a] & sig[b]) == 1 ? 0 : 1;
        }
        uint256 nOut = outs[id];
        out = new bytes((nOut + 7) / 8);
        uint256 first = sig.length - nOut;
        for (uint256 k = 0; k < nOut; k++) {
            if (sig[first + k] == 1) out[k / 8] = bytes1(uint8(out[k / 8]) | uint8(1 << (k % 8)));
        }
    }
}
