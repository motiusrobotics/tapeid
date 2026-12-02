# TapeID X Layer registry evidence

Network: X Layer mainnet, chain 196

## Contracts

- Registry implementation:
  `0xac96000d0542d8eee3319f01e3c72686fa42e63c`
- Registry factory:
  `0x54f1b302b04232e1ce1a3f07e6ba3fdf8c237311`
- `tapeid.eth` registry:
  `0xda6915474d2baded0d8629a3a01deb423dd6f5e2`
- TapeID Registrar:
  `0xca04cdb42133c112be827fe4d4b626a1ea52c309`

## Verification

- `namehash("tapeid.eth")`:
  `0x2f6fdde857470a5db278374c39544c365bc608ae9df1b813753cbbf1f0d4da18`
- Registry base node matches.
- Registrar base node matches.
- Registrar points to the registry above.
- Registry accepts the Registrar.
- Registry and Registrar owner:
  `0x3f665386b41Fa15c5ccCeE983050a236E6a10108`
- `relayerRestricted` was disabled, so users can submit their own
  signature-authorized registration and pay their own gas.

## Transactions

- Deploy implementation:
  `0xe454a6365dd95746359aa3be75115e0755942a21890d7d0fab67013dad48c0ad`
- Deploy factory:
  `0xbc285fb173fb4cab925411230091eacfda24dee3e996caea6445cc9bf8d26c16`
- Create registry:
  `0x68970eb2191fb4dfead99e8d946156805e6251667615cec82f70e539be457b9a`
- Deploy Registrar:
  `0xc453c5b8fe04ccc03a3e2e85cf970ee63f5189ee721e77c83cd76901e28582eb`
- Authorize Registrar:
  `0x4adfd17e15009d2fc7229cf92e52aa160c4186b61fe972c5bcb67dbb04ed27a0`
- Open user-paid registration:
  `0x23e509a86bac544fd4c0691a8b75119851ba5fff3605ee5642b3fa4b29cdedc6`

All six receipts returned status `success`.
