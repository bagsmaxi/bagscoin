# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Bagscoin is a Windows 98-styled web application for exploring Bags.fm tokens on Solana. It displays real-time token data including prices, market caps, volumes, and fee/rewards information from the Bags.fm platform. Features an "Unclaimed Fees" tab that shows tokens with pending fees to claim.

## Commands

**Local Development:**
```bash
npm install          # Install dependencies
npm start            # Start server at http://localhost:3001
node server.js       # Alternative way to start
```

**Windows Quick Start:**
```bash
start.bat            # Runs npm install and starts server
```

## Architecture

### Frontend (Vanilla JS, Single Page)
- `index.html` - Main entry point, uses 98.css for Windows 98 styling
- `app.js` - Main application logic (`App` object): state management, UI rendering, event handling, wallet integration
- `api.js` - API service layer (`API` object): all external API calls, data normalization, caching
- `styles.css` - Custom styles extending 98.css

### Backend
- `server.js` - Local development server with API proxying (handles CORS)
- `api/` - Vercel serverless functions for production deployment:
  - `api/bags/creator.js` - Proxy to Bags.fm creator endpoint
  - `api/bags/claim-stats.js` - Proxy to Bags.fm claim stats endpoint
  - `api/bags/lifetime-fees.js` - Proxy to Bags.fm lifetime fees endpoint
  - `api/helius/rpc.js` - Proxy to Helius RPC for token discovery

### External APIs Used
- **DexScreener API** (`api.dexscreener.com`) - Token prices, market data, pair info
- **Bags.fm API** (`public-api-v2.bags.fm`) - Creator info, fee recipients, claim stats (requires API key)
- **Helius RPC** (`mainnet.helius-rpc.com`) - Solana token discovery via DAS API
- **Jupiter API** (`lite-api.jup.ag`) - Swap quotes and transactions (trading feature)

### Key Data Flow
1. Token discovery: Multiple strategies (DexScreener search, known addresses, Helius program account scanning)
2. Bags tokens are identified by addresses ending in "BAGS" (case insensitive)
3. Data normalized via `API.normalizeTokenData()` before display
4. Bags.fm specific data (fees, creators) fetched on-demand when modal opens

## Environment Variables

Required in `.env` (copy from `.env.example`):
```
PORT=3001
BAGS_API_KEY=your_bags_api_key     # Get from https://dev.bags.fm
HELIUS_RPC_URL=https://mainnet.helius-rpc.com/?api-key=your_key  # Get from https://helius.dev
```

## Deployment

Production is deployed on Vercel. The `vercel.json` configures:
- Serverless functions in `/api/` directory
- Static file serving for frontend assets
- Route mapping for API endpoints

## Key Implementation Details

- Bags tokens are filtered by checking if `address.toLowerCase().endsWith('bags')`
- Programs: `BAGSB9TpGrZxQbEsrEznv5jXXdwyP6AXerN8aVRiAmcv` (Bags creator), `dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN` (Meteora DBC)
- Auto-refresh every 15 seconds (configurable in `App.config.refreshInterval`)
- Trading feature exists but is disabled/hidden in current version
- Chart data is approximated from price changes (no historical OHLCV in free DexScreener API)

## Unclaimed Fees Feature

The "Unclaimed Fees" tab scans all discovered tokens and shows those with unclaimed fee rewards:
- `API.getTokenUnclaimedFees(tokenMint)` - calculates unclaimed = lifetime - claimed
- `API.getTokensWithUnclaimedFees(tokens, progressCallback)` - batch processes tokens
- Requires valid `BAGS_API_KEY` for lifetime-fees and claim-stats endpoints
- Table shows: Token, Price, Market Cap, Lifetime Fees, Claimed, Unclaimed
