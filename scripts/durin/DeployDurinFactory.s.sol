// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

// Deploys Durin's L2Registry implementation and L2RegistryFactory with plain
// CREATE, for chains Durin has no official factory on (BNB Chain among them).
//
// This file is meant to be run from a checkout of Durin
// (github.com/namestonehq/durin, MIT), which provides the imports:
//
//   git clone https://github.com/namestonehq/durin && cd durin
//   git submodule update --init --depth 1 lib/openzeppelin-contracts lib/ens-contracts lib/forge-std lib/solidity-stringutils
//   cp ../tapeid/scripts/durin/DeployDurinFactory.s.sol scripts/
//   forge script scripts/DeployDurinFactory.s.sol --rpc-url $BSC_RPC_URL --broadcast --ledger   # or --interactive
//
// The factory address it prints goes into config/chains.json, l2.durinRegistryFactory.

import "forge-std/Script.sol";
import "src/L2Registry.sol";
import "src/L2RegistryFactory.sol";

contract DeployDurinFactory is Script {
    function run() external returns (address implementation, address factory) {
        vm.startBroadcast();
        implementation = address(new L2Registry());
        factory = address(new L2RegistryFactory(implementation));
        vm.stopBroadcast();
        console.log("L2Registry implementation", implementation);
        console.log("L2RegistryFactory", factory);
    }
}
