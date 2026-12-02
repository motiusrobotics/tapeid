# TapeID X Layer processor evidence

Network: X Layer mainnet, chain **196**

## Deployed contracts

- Processor: `0xba2bdac7d42d1b141cf43e8b5d0a9ffb19fc91c0`
- Transistors: `0x165320d844b38f3b8408576d7ad7ea87206aab9d`
- Processor name: `TapeID`
- NAND supply cap: `1,000,000`
- NAND price: `10,000` base units = `0.0001 BEM`
- Protocol fee: `1,000,000` base units = `0.01 BEM`
- Tape-out fee: `0.0013 OKB`

## Guard circuit

- Circuit ID: `1`
- Owner: `0x3f665386b41Fa15c5ccCeE983050a236E6a10108`
- Gates: `45`
- Logic depth: `18`
- Inputs / outputs: `10 / 2`
- Stored netlist: `315` bytes
- SHA-256:
  `311600a660664000a6dfc2eee62e81e64ec3b3fb93a6693e966e5b7079585ee0`
- Exhaustive local cases: `1,024`

## Transactions

- Approve factory:
  `0x415ea632f616cffe81e18e6fe19cc044077cd90c1841e3548a3adfdcbc18b136`
- Create processor:
  `0xd214bbe995dcc1f6a148fc9486f9c99f8c7094c962ffe6495fea71c61673596b`
- Approve transistors:
  `0x099f0ffff7f115c70e5b89b1e0a65388313f1281b6e1e0638ddedb07ffdf7866`
- Mint 45 NAND:
  `0x00a10f1d8d6abddcb4d457f54d3902eae5e5a2793e6f3029dccc19e0ad7b1a21`
- Tape out:
  `0x97da46ecbcb5b43bd858dc005c43ae5cf23eb4d6a7f33c5e9613a0fb0eb50721`

All five receipts returned status `success`.

Actual resource spend:

- BEM spent: `0.1145 BEM`
- Gas across all five transactions: `1,436,601`
- Gas cost: `0.000028732021436601 OKB`
- Fixed tape-out fee: `0.0013 OKB`
- Total OKB spent by these five transactions: `0.001328732021436601 OKB`

## Eval samples

| Input word | Output word |
| ---: | ---: |
| 0 | 2 |
| 17 | 3 |
| 255 | 3 |
| 511 | 0 |
| 1023 | 0 |

The processor's stored 315-byte netlist matched the compiled netlist byte for
byte. The SHA-256 above is over those raw bytes.
