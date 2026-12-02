# TapeID free-claim activation

Status: implemented in the API and claim UI; enabled with the configured public
campaign post.

## Why this exists

A free claim must create distribution without creating an unbounded gas bill. TapeID copied
the activation shape used by StonkBrokers:

- the NFT can exist independently;
- activation creates the current service relationship;
- transferring the NFT invalidates the old activation;
- the new owner must activate from their own account;
- one account cannot farm the same benefit repeatedly.

TapeID does not copy StonkBrokers' token, yield or fee-distribution claims.

## Free-claim rules

1. Connect the wallet that will own the name.
2. Quote the configured official campaign post with a public post containing:
   - `#TapeID`
   - `@TapeOutWorld`
   - `@XLayerOfficial`
   - the text `TapeID`
3. Paste the public X status URL into the claim page.
4. The API fetches the live post, reads its author and text, and records the post ID,
   X handle and wallet before issuing a registration challenge.
5. One X account, one X post and one wallet can each unlock one free claim.
6. The campaign is capped at 50 activations per day and 500 in total.
7. The user signs the Name registration and sends the X Layer transaction from
   their own wallet; TapeID does not sponsor gas.
8. The free name references the canonical Guard Circuit. No new NAND is burned
   for each free claimant.

## Configuration

The API reads `config/limits.json` and the following environment variables:

```text
TAPEID_X_CAMPAIGN_ENABLED=true
TAPEID_X_CAMPAIGN_POST_URL=https://x.com/<account>/status/<post-id>
```

`config/limits.json` also carries `postTemplate.en` and `postTemplate.zh`.
The claim page pre-fills the template matching the visitor's current language
and appends the configured campaign post URL.

If no official post is configured, the free-claim UI stays closed. Gas is
always paid by the claimant.

## Transfer behaviour

The X activation is tied to the label, wallet and post. The public name response
marks it active only while the current on-chain owner matches the activating
wallet. After a transfer, the old record is displayed as inactive.

## Storage and abuse controls

Postgres enforces uniqueness on:

- lowercased X handle;
- X post id;
- lowercased wallet address.

The first campaign is capped at 500 total activations and 50 per day. Gas is
paid by the user throughout the campaign.
