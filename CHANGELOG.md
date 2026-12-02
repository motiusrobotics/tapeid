# Changelog

## Unreleased

- Moved to BNB Chain (chain 56). Names display as `name.tape`.
- Added rule certificates: a spending rule compiled to a NAND circuit and taped
  out on TapeOut, linked from the name card.
- Added the rule record: the bound wallet's outgoing stablecoin transfers,
  judged by the taped-out circuit with free `eval` calls.
- Removed files inherited from the source project (deployment records, name
  snapshots, server configs).
- The web build uses local font files and no longer downloads fonts.
