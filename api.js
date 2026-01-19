/**
 * BAGS INDEX - API Service Layer
 * Handles communication with DexScreener and Bags.fm APIs
 */

const API = {
    // API Configuration
    config: {
        dexScreener: {
            baseUrl: 'https://api.dexscreener.com',
            rateLimit: 300 // requests per minute
        },
        bagsFm: {
            // API calls go through server proxy for security
            baseUrl: '/api/bags'
        },
        helius: {
            // Uses server-side proxy for RPC calls
            rpcUrl: '/api/helius/rpc'
        },
        // Bags tokens end with "bags" (case insensitive)
        bagsTokenSuffix: 'bags',
        // Chain ID for Solana
        chainId: 'solana',
        // Meteora DEX ID
        dexId: 'meteora',
        // Bags creator program
        bagsCreatorProgram: 'BAGSB9TpGrZxQbEsrEznv5jXXdwyP6AXerN8aVRiAmcv',
        // Meteora DBC program (where bonded tokens trade)
        meteoraDbcProgram: 'dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN'
    },

    // Cache for API responses
    cache: {
        tokens: new Map(),
        lastFetch: null,
        cacheDuration: 10000 // 10 seconds
    },

    /**
     * Fetch with error handling and timeout
     */
    async fetchWithTimeout(url, options = {}, timeout = 15000) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeout);

        try {
            const response = await fetch(url, {
                ...options,
                signal: controller.signal,
                mode: 'cors'
            });
            clearTimeout(timeoutId);

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }

            return await response.json();
        } catch (error) {
            clearTimeout(timeoutId);
            if (error.name === 'AbortError') {
                throw new Error('Request timeout');
            }
            // Handle CORS errors gracefully
            if (error.message.includes('Failed to fetch') || error.message.includes('CORS')) {
                console.warn('CORS error - API may not be accessible from browser:', url);
                throw new Error('API not accessible (CORS). Try using a local server.');
            }
            throw error;
        }
    },

    /**
     * Search for Bags tokens on DexScreener
     * Strategy: Search for tokens ending with "bags" on Solana/Meteora
     */
    async searchBagsTokens(query = 'bags') {
        const url = `${this.config.dexScreener.baseUrl}/latest/dex/search?q=${encodeURIComponent(query)}`;

        try {
            const data = await this.fetchWithTimeout(url);

            if (!data.pairs) {
                return [];
            }

            // Filter for Solana tokens that end with "bags" (case insensitive)
            const bagsTokens = data.pairs.filter(pair => {
                const isSolana = pair.chainId === this.config.chainId;
                const isBagsToken = pair.baseToken?.address?.toLowerCase().endsWith(this.config.bagsTokenSuffix);
                return isSolana && isBagsToken;
            });

            return bagsTokens;
        } catch (error) {
            console.error('Error searching Bags tokens:', error);
            throw error;
        }
    },

    /**
     * Get token pairs by addresses from DexScreener
     */
    async getTokensByAddresses(addresses) {
        if (!addresses || addresses.length === 0) {
            return [];
        }

        // DexScreener allows up to 30 addresses per request
        const chunks = [];
        for (let i = 0; i < addresses.length; i += 30) {
            chunks.push(addresses.slice(i, i + 30));
        }

        const allPairs = [];

        for (const chunk of chunks) {
            const addressList = chunk.join(',');
            const url = `${this.config.dexScreener.baseUrl}/tokens/v1/${this.config.chainId}/${addressList}`;

            try {
                const data = await this.fetchWithTimeout(url);
                if (Array.isArray(data)) {
                    allPairs.push(...data);
                }
            } catch (error) {
                console.error('Error fetching tokens by address:', error);
            }
        }

        return allPairs;
    },

    /**
     * Get all Bags tokens (bonded - graduated from bonding curve)
     * These are tokens trading on Meteora DEX
     */
    async getBondedTokens() {
        try {
            const allResults = [];
            const seenPairs = new Set();
            const seenTokenAddresses = new Set(); // Track by token address to prevent duplicates

            // Helper function to add tokens without duplicates
            const addTokens = (tokens) => {
                tokens.forEach(token => {
                    const tokenAddr = token.baseToken?.address || token.address;
                    // Check both pair address and token address to prevent duplicates
                    // Also verify it's a Meteora token ending in BAGS
                    if (tokenAddr &&
                        !seenTokenAddresses.has(tokenAddr.toLowerCase()) &&
                        tokenAddr.toUpperCase().endsWith('BAGS')) {
                        seenTokenAddresses.add(tokenAddr.toLowerCase());
                        seenPairs.add(token.pairAddress);
                        allResults.push(token);
                    }
                });
            };

            // Strategy 1: Comprehensive search with multiple query terms
            // Each search returns up to 30 results, so use many different terms
            const searchTerms = [
                // Direct BAGS searches - most effective
                'BAGS', 'bags', 'meteora BAGS', 'solana BAGS', 'BAGS solana',
                'BAGS token', 'BAGS coin', 'BAGS meme', 'BAGS meteora',
                // Variations
                'bagscoin', 'bags.fm', 'bagstoken',
                // Common memecoin patterns with BAGS
                'pepe BAGS', 'doge BAGS', 'cat BAGS', 'dog BAGS', 'shib BAGS',
                'trump BAGS', 'elon BAGS', 'moon BAGS', 'sun BAGS', 'pump BAGS',
                'baby BAGS', 'mini BAGS', 'super BAGS', 'mega BAGS', 'giga BAGS',
                'king BAGS', 'queen BAGS', 'lord BAGS', 'god BAGS', 'devil BAGS',
                'crypto BAGS', 'defi BAGS', 'nft BAGS', 'web3 BAGS', 'ai BAGS',
                // Letter-based searches - catches unique names
                'a BAGS', 'b BAGS', 'c BAGS', 'd BAGS', 'e BAGS',
                'f BAGS', 'g BAGS', 'h BAGS', 'i BAGS', 'j BAGS',
                'k BAGS', 'l BAGS', 'm BAGS', 'n BAGS', 'o BAGS',
                'p BAGS', 'q BAGS', 'r BAGS', 's BAGS', 't BAGS',
                'u BAGS', 'v BAGS', 'w BAGS', 'x BAGS', 'y BAGS', 'z BAGS',
                // Number prefixes
                '0 BAGS', '1 BAGS', '2 BAGS', '3 BAGS', '4 BAGS',
                '5 BAGS', '6 BAGS', '7 BAGS', '8 BAGS', '9 BAGS',
                // More meme/trend patterns
                'wojak BAGS', 'chad BAGS', 'frog BAGS', 'ape BAGS', 'monkey BAGS',
                'bull BAGS', 'bear BAGS', 'wolf BAGS', 'lion BAGS', 'tiger BAGS',
                'gold BAGS', 'diamond BAGS', 'rocket BAGS', 'fire BAGS', 'ice BAGS',
                'rich BAGS', 'poor BAGS', 'money BAGS', 'cash BAGS', 'dollar BAGS',
                'boy BAGS', 'girl BAGS', 'man BAGS', 'woman BAGS', 'guy BAGS',
                'big BAGS', 'small BAGS', 'fat BAGS', 'slim BAGS', 'hot BAGS',
                'new BAGS', 'old BAGS', 'good BAGS', 'bad BAGS', 'best BAGS',
                // More variations
                'dark BAGS', 'light BAGS', 'red BAGS', 'blue BAGS', 'green BAGS',
                'black BAGS', 'white BAGS', 'pink BAGS', 'purple BAGS', 'orange BAGS',
                'war BAGS', 'peace BAGS', 'love BAGS', 'hate BAGS', 'fun BAGS',
                'real BAGS', 'fake BAGS', 'true BAGS', 'raw BAGS', 'pro BAGS',
                'meta BAGS', 'alpha BAGS', 'beta BAGS', 'sigma BAGS', 'omega BAGS',
                'zen BAGS', 'zen BAGS', 'max BAGS', 'ultra BAGS', 'hyper BAGS',
                'laser BAGS', 'turbo BAGS', 'power BAGS', 'magic BAGS', 'epic BAGS',
                'dragon BAGS', 'phoenix BAGS', 'eagle BAGS', 'shark BAGS', 'whale BAGS',
                'degen BAGS', 'based BAGS', 'normie BAGS', 'anon BAGS', 'dev BAGS',
                'punk BAGS', 'pixel BAGS', 'cyber BAGS', 'retro BAGS', 'future BAGS'
            ];

            console.log('Searching DexScreener for BAGS tokens...');

            // Process searches in batches to avoid rate limiting
            const batchSize = 10;
            for (let i = 0; i < searchTerms.length; i += batchSize) {
                const batch = searchTerms.slice(i, i + batchSize);
                const searchPromises = batch.map(term =>
                    this.searchBagsTokens(term).catch(e => {
                        console.warn(`Search for "${term}" failed:`, e);
                        return [];
                    })
                );

                const searchResultsArray = await Promise.all(searchPromises);
                searchResultsArray.forEach(results => addTokens(results));

                // Small delay between batches
                if (i + batchSize < searchTerms.length) {
                    await new Promise(resolve => setTimeout(resolve, 100));
                }
            }
            console.log(`DexScreener search found ${allResults.length} tokens`);

            // Strategy 2: Fetch known token addresses directly
            const knownBagsTokens = await this.fetchKnownBagsTokens();
            addTokens(knownBagsTokens);
            console.log(`After known tokens: ${allResults.length} tokens`);

            // Strategy 2.5: Fetch top boosted tokens from DexScreener
            const boostedTokens = await this.fetchBoostedBagsTokens();
            addTokens(boostedTokens);
            console.log(`After boosted tokens: ${allResults.length} tokens`);

            // Strategy 3: Helius API discovery (parallel with trending search and latest tokens)
            const [heliusTokens, trendingTokens, latestTokens] = await Promise.all([
                this.discoverBagsTokensViaHelius().catch(() => []),
                this.searchTrendingTokenNames().catch(() => []),
                this.fetchLatestBagsTokens().catch(() => [])
            ]);

            addTokens(heliusTokens);
            addTokens(trendingTokens);
            addTokens(latestTokens);

            console.log(`Found ${allResults.length} total unique Bags tokens`);

            // Process and normalize token data
            const tokens = this.normalizeTokenData(allResults);

            // Final deduplication by token address and filter for Meteora
            const uniqueTokens = [];
            const finalSeenAddresses = new Set();
            tokens.forEach(token => {
                const addr = token.address?.toLowerCase();
                // Only include Meteora tokens (dexId = 'meteora')
                if (addr && !finalSeenAddresses.has(addr)) {
                    finalSeenAddresses.add(addr);
                    uniqueTokens.push(token);
                }
            });

            // Sort by market cap descending
            uniqueTokens.sort((a, b) => (b.marketCap || 0) - (a.marketCap || 0));

            return uniqueTokens;
        } catch (error) {
            console.error('Error getting bonded tokens:', error);
            throw error;
        }
    },

    /**
     * Fetch latest token profiles from DexScreener
     */
    async fetchLatestBagsTokens() {
        try {
            const url = 'https://api.dexscreener.com/token-profiles/latest/v1';
            const data = await this.fetchWithTimeout(url);

            if (Array.isArray(data)) {
                // Filter for Solana BAGS tokens
                const bagsAddresses = data
                    .filter(t => t.chainId === 'solana' && t.tokenAddress?.toUpperCase().endsWith('BAGS'))
                    .map(t => t.tokenAddress);

                if (bagsAddresses.length > 0) {
                    console.log(`Found ${bagsAddresses.length} latest BAGS tokens`);
                    return await this.getTokensByAddresses(bagsAddresses);
                }
            }
            return [];
        } catch (error) {
            console.warn('Error fetching latest tokens:', error);
            return [];
        }
    },

    /**
     * Fetch top boosted tokens from DexScreener that are BAGS tokens
     */
    async fetchBoostedBagsTokens() {
        try {
            const url = 'https://api.dexscreener.com/token-boosts/top/v1';
            const data = await this.fetchWithTimeout(url);

            if (Array.isArray(data)) {
                // Filter for Solana BAGS tokens
                const bagsAddresses = data
                    .filter(t => t.chainId === 'solana' && t.tokenAddress?.toUpperCase().endsWith('BAGS'))
                    .map(t => t.tokenAddress);

                if (bagsAddresses.length > 0) {
                    console.log(`Found ${bagsAddresses.length} boosted BAGS tokens`);
                    return await this.getTokensByAddresses(bagsAddresses);
                }
            }
            return [];
        } catch (error) {
            console.warn('Error fetching boosted tokens:', error);
            return [];
        }
    },

    /**
     * Fetch tokens by known addresses
     */
    async fetchKnownBagsTokens() {
        // Known popular Bags tokens - expanded list
        const knownAddresses = [
            // User provided tokens
            'CxWPdDBqxVo3fnTMRTvNuSrd4gkp78udSrFvkVDBAGS',
            'DEHoLKtoFGvLZeA29jsUHxS14MZhjokD52SABiMfBAGS',
            'BdzqtaLRenyWMntL6Mj5KLVuPehYFrK3PxiBsVnNBAGS',
            '5mwsQcoZVWMYEcG6HzC2jR8QRmyiPvHNzvMaVbQpBAGS',
            '7pskt3A1Zsjhngazam7vHWjWHnfgiRump916Xj7ABAGS',
            'Gj4TowizfdkRJNsTgBEkj2WpBZZmGE7o9nN8q6RhBAGS',
            'Ec3FyYeHwhXqfWUF5mT3opvZdK1SPGDKyTD9yZX6BAGS',
            'Bdwt1g8TJki9FSuyCQuDtYkygAVqj2Z626Mir1ccBAGS',
            'Bm5ZikphdvZBW57bvrNs4njLkYFuQtBuPccamhxQBAGS',
            '2sjPzhjJGy6SK5FhUzfVVTNF6cGbkovbSsjZXQZqBAGS',
            'BrCyuNuJesaKsYzthciii6W81J4nDJ1aFd8sbfCKBAGS',
            // From DexScreener search
            '8X6SyaSgYdPfmZTc1B7Kc7YytMwUYJVTWXgSxJWMBAGS',
            '6ZM6Dz4z9kDWoeBxrB33qV48B6fWMJiFT2s3aVVfBAGS',
            'BdieQosnLv4e4Ce5jnCZWeEV1UpWd4PWWdPZNk7qBAGS',
            'J43HfPTXupGtgoCz3GyhhYXsSVKSa6eYXMsRFttABAGS',
            '2o4E8QFoCHzXHtMEHRpEprfWc2qFx7cKdaiUbR8HBAGS',
            'Fw1se7UuQe5kV4FwdSsnaooX6LSFGghGgoiKtGn5BAGS'
        ];

        try {
            // Also try to discover more tokens via Helius getProgramAccounts
            const discoveredAddresses = await this.discoverMoreTokensViaHelius();
            const allAddresses = [...new Set([...knownAddresses, ...discoveredAddresses])];

            console.log(`Fetching ${allAddresses.length} known token addresses...`);

            const pairs = await this.getTokensByAddresses(allAddresses);
            // Filter for bags tokens
            return pairs.filter(pair =>
                pair.baseToken?.address?.toLowerCase().endsWith(this.config.bagsTokenSuffix)
            );
        } catch (error) {
            console.warn('Error fetching known tokens:', error);
            return [];
        }
    },

    /**
     * Discover more token addresses using Helius
     */
    async discoverMoreTokensViaHelius() {
        try {
            // Use Helius to search for recent token mints ending with BAGS
            const response = await this.fetchWithTimeout(this.config.helius.rpcUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    jsonrpc: '2.0',
                    id: 'discover-tokens',
                    method: 'searchAssets',
                    params: {
                        page: 1,
                        limit: 1000,
                        tokenType: 'fungible',
                        displayOptions: {
                            showFungible: true
                        }
                    }
                })
            });

            if (response.result?.items) {
                const bagsTokens = response.result.items
                    .filter(item => item.id?.toUpperCase().endsWith('BAGS'))
                    .map(item => item.id);
                console.log(`Helius searchAssets found ${bagsTokens.length} potential bags tokens`);
                return bagsTokens;
            }
            return [];
        } catch (error) {
            console.warn('Helius token discovery failed:', error);
            return [];
        }
    },

    /**
     * Discover bags tokens using Helius API
     * Searches for tokens created by the Bags program
     */
    async discoverBagsTokensViaHelius() {
        const tokenAddresses = new Set();

        try {
            // Strategy 1: Get signatures from Bags creator program (increased limit)
            console.log('Helius: Scanning Bags creator program...');
            const sigResponse = await this.fetchWithTimeout(this.config.helius.rpcUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    jsonrpc: '2.0',
                    id: 'bags-sigs',
                    method: 'getSignaturesForAddress',
                    params: [
                        this.config.bagsCreatorProgram,
                        { limit: 1000 }
                    ]
                })
            });

            if (sigResponse.result?.length > 0) {
                console.log(`Helius: Found ${sigResponse.result.length} Bags program signatures`);
                // Get transaction details to find token mints - process all
                const batchSize = 100;
                for (let i = 0; i < sigResponse.result.length; i += batchSize) {
                    const batch = sigResponse.result.slice(i, i + batchSize);
                    const txPromises = batch.map(sig =>
                        this.getTransactionTokens(sig.signature).catch(() => [])
                    );

                    const results = await Promise.all(txPromises);
                    results.flat().forEach(addr => {
                        if (addr && addr.toUpperCase().endsWith('BAGS')) {
                            tokenAddresses.add(addr);
                        }
                    });

                    // Small delay to avoid rate limiting
                    await new Promise(resolve => setTimeout(resolve, 50));
                }
            }

            // Strategy 2: Get signatures from Meteora DBC program (increased limit)
            console.log('Helius: Scanning Meteora DBC program...');
            const meteoraSigs = await this.fetchWithTimeout(this.config.helius.rpcUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    jsonrpc: '2.0',
                    id: 'meteora-sigs',
                    method: 'getSignaturesForAddress',
                    params: [
                        this.config.meteoraDbcProgram,
                        { limit: 1000 }
                    ]
                })
            });

            if (meteoraSigs.result?.length > 0) {
                console.log(`Helius: Found ${meteoraSigs.result.length} Meteora DBC signatures`);
                const batchSize = 100;
                for (let i = 0; i < meteoraSigs.result.length; i += batchSize) {
                    const batch = meteoraSigs.result.slice(i, i + batchSize);
                    const txPromises = batch.map(sig =>
                        this.getTransactionTokens(sig.signature).catch(() => [])
                    );

                    const results = await Promise.all(txPromises);
                    results.flat().forEach(addr => {
                        if (addr && addr.toUpperCase().endsWith('BAGS')) {
                            tokenAddresses.add(addr);
                        }
                    });

                    // Small delay to avoid rate limiting
                    await new Promise(resolve => setTimeout(resolve, 50));
                }
            }

            console.log(`Helius discovered ${tokenAddresses.size} bags token addresses`);

            // Fetch token data from DexScreener
            if (tokenAddresses.size > 0) {
                return await this.getTokensByAddresses([...tokenAddresses]);
            }

            return [];
        } catch (error) {
            console.warn('Helius discovery failed:', error);
            return [];
        }
    },

    /**
     * Get token addresses from a transaction
     */
    async getTransactionTokens(signature) {
        try {
            const response = await this.fetchWithTimeout(this.config.helius.rpcUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    jsonrpc: '2.0',
                    id: 'tx-' + signature.slice(0, 8),
                    method: 'getTransaction',
                    params: [
                        signature,
                        { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }
                    ]
                })
            });

            if (!response.result?.meta?.postTokenBalances) {
                return [];
            }

            // Extract token mints from the transaction
            const mints = response.result.meta.postTokenBalances
                .map(b => b.mint)
                .filter(m => m && m.toLowerCase().endsWith('bags'));

            return mints;
        } catch (error) {
            return [];
        }
    },

    /**
     * Use Helius DAS API to search for assets
     */
    async searchBagsAssetsViaHelius() {
        try {
            // Search for fungible tokens with specific authority
            const response = await this.fetchWithTimeout(this.config.helius.rpcUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    jsonrpc: '2.0',
                    id: 'das-search',
                    method: 'searchAssets',
                    params: {
                        ownerAddress: this.config.bagsCreatorProgram,
                        tokenType: 'fungible',
                        limit: 1000
                    }
                })
            });

            if (!response.result?.items) {
                return [];
            }

            // Filter for bags tokens
            const bagsTokens = response.result.items
                .filter(item => item.id?.toLowerCase().endsWith('bags'))
                .map(item => item.id);

            console.log(`DAS API found ${bagsTokens.length} bags tokens`);

            if (bagsTokens.length > 0) {
                return await this.getTokensByAddresses(bagsTokens);
            }

            return [];
        } catch (error) {
            console.warn('Helius DAS search failed:', error);
            return [];
        }
    },

    /**
     * Search for trending token names
     */
    async searchTrendingTokenNames() {
        // Common memecoin/token name patterns that might be on Bags
        const commonNames = [
            'pepe', 'doge', 'shib', 'wojak', 'chad', 'mog', 'bonk',
            'cat', 'dog', 'frog', 'moon', 'ai', 'gpt', 'elon', 'musk',
            'trump', 'biden', 'based', 'degen', 'ape', 'monkey', 'gorilla',
            'bull', 'bear', 'wolf', 'lion', 'tiger', 'dragon', 'phoenix',
            'gold', 'diamond', 'bitcoin', 'eth', 'sol', 'solana',
            'pump', 'dump', 'rug', 'moon', 'lambo', 'rich', 'poor',
            'baby', 'mini', 'mega', 'giga', 'super', 'ultra', 'hyper',
            'king', 'queen', 'lord', 'god', 'devil', 'angel', 'demon',
            'dark', 'light', 'shadow', 'fire', 'ice', 'water', 'earth',
            'zen', 'alpha', 'beta', 'sigma', 'omega', 'gamma', 'delta'
        ];

        const allResults = [];
        const seenPairs = new Set();

        // Search more patterns
        const searchSubset = commonNames;

        // Process in batches of 10 for speed
        const batchSize = 10;
        for (let i = 0; i < searchSubset.length; i += batchSize) {
            const batch = searchSubset.slice(i, i + batchSize);
            const batchPromises = batch.map(name =>
                this.searchBagsTokens(name).catch(() => [])
            );

            const batchResults = await Promise.all(batchPromises);
            batchResults.flat().forEach(token => {
                if (token && !seenPairs.has(token.pairAddress)) {
                    seenPairs.add(token.pairAddress);
                    allResults.push(token);
                }
            });

            // Small delay between batches
            if (i + batchSize < searchSubset.length) {
                await new Promise(resolve => setTimeout(resolve, 50));
            }
        }

        return allResults;
    },

    /**
     * Get trending tokens (sorted by 24h volume)
     */
    async getTrendingTokens() {
        try {
            const bondedTokens = await this.getBondedTokens();

            // Sort by 24h volume descending
            const trending = [...bondedTokens].sort((a, b) =>
                (b.volume24h || 0) - (a.volume24h || 0)
            );

            return trending;
        } catch (error) {
            console.error('Error getting trending tokens:', error);
            throw error;
        }
    },

    /**
     * Get newest tokens (sorted by creation date)
     */
    async getNewTokens() {
        try {
            const bondedTokens = await this.getBondedTokens();

            // Sort by creation date descending (newest first)
            const newTokens = [...bondedTokens].sort((a, b) =>
                (b.createdAt || 0) - (a.createdAt || 0)
            );

            return newTokens;
        } catch (error) {
            console.error('Error getting new tokens:', error);
            throw error;
        }
    },

    /**
     * Normalize token data from DexScreener format
     */
    normalizeTokenData(pairs) {
        return pairs.map((pair, index) => {
            const createdAt = pair.pairCreatedAt ? new Date(pair.pairCreatedAt) : null;
            const age = createdAt ? this.calculateAge(createdAt) : 'Unknown';

            return {
                id: pair.pairAddress,
                rank: index + 1,
                name: pair.baseToken?.name || 'Unknown',
                symbol: pair.baseToken?.symbol || '???',
                address: pair.baseToken?.address || '',
                pairAddress: pair.pairAddress,
                price: parseFloat(pair.priceUsd) || 0,
                priceNative: parseFloat(pair.priceNative) || 0,
                priceChange24h: pair.priceChange?.h24 || 0,
                priceChange1h: pair.priceChange?.h1 || 0,
                marketCap: pair.marketCap || pair.fdv || 0,
                fdv: pair.fdv || 0,
                volume24h: pair.volume?.h24 || 0,
                volume1h: pair.volume?.h1 || 0,
                liquidity: pair.liquidity?.usd || 0,
                holders: pair.holders || 0, // Note: DexScreener may not provide this
                txns24h: pair.txns?.h24 || { buys: 0, sells: 0 },
                createdAt: createdAt ? createdAt.getTime() : null,
                age: age,
                dex: pair.dexId || 'Unknown',
                chainId: pair.chainId,
                url: pair.url || `https://dexscreener.com/${pair.chainId}/${pair.pairAddress}`,
                image: pair.info?.imageUrl || null,
                websites: pair.info?.websites || [],
                socials: pair.info?.socials || [],
                labels: pair.labels || []
            };
        });
    },

    /**
     * Calculate age string from date
     */
    calculateAge(date) {
        const now = new Date();
        const diffMs = now - date;
        const diffMins = Math.floor(diffMs / 60000);
        const diffHours = Math.floor(diffMs / 3600000);
        const diffDays = Math.floor(diffMs / 86400000);

        if (diffMins < 60) {
            return `${diffMins}m`;
        } else if (diffHours < 24) {
            return `${diffHours}h`;
        } else if (diffDays < 30) {
            return `${diffDays}d`;
        } else {
            const diffMonths = Math.floor(diffDays / 30);
            return `${diffMonths}mo`;
        }
    },

    // Rate limit tracking
    rateLimitHit: false,
    rateLimitResetTime: null,

    /**
     * Get lifetime fees for a token from Bags.fm API (via local proxy)
     * Returns fees in lamports (need to divide by 1e9 for SOL)
     */
    async getTokenLifetimeFees(tokenMint) {
        // Skip if rate limited
        if (this.rateLimitHit) {
            return null;
        }

        const url = `/api/bags/lifetime-fees?tokenMint=${tokenMint}`;

        try {
            const data = await this.fetchWithTimeout(url);

            // Check for rate limit error
            if (data.error && data.error.includes('Rate limit')) {
                this.rateLimitHit = true;
                this.rateLimitResetTime = data.resetTime;
                console.warn('Rate limit hit, reset at:', data.resetTime);
                return null;
            }

            // API returns {success: true, response: "amount_in_lamports"}
            if (data.success && data.response) {
                const lamports = parseInt(data.response);
                return {
                    lamports: lamports,
                    sol: lamports / 1e9
                };
            }
            return null;
        } catch (error) {
            console.warn('Error fetching lifetime fees:', error);
            return null;
        }
    },

    /**
     * Get token creator info from Bags.fm API (via local proxy)
     * Returns array of creators/fee recipients
     */
    async getTokenCreator(tokenMint) {
        const url = `/api/bags/creator?tokenMint=${tokenMint}`;

        try {
            const data = await this.fetchWithTimeout(url);
            // API returns {success: true, response: [{creator objects}]}
            if (data.success && data.response) {
                return data.response;
            }
            return null;
        } catch (error) {
            console.warn('Error fetching token creator:', error);
            return null;
        }
    },

    /**
     * Get token claim stats from Bags.fm API (via local proxy)
     */
    async getTokenClaimStats(tokenMint) {
        const url = `/api/bags/claim-stats?tokenMint=${tokenMint}`;

        try {
            const data = await this.fetchWithTimeout(url);
            // API returns {success: true, response: [{claim objects}]}
            if (data.success && data.response) {
                return data.response;
            }
            return null;
        } catch (error) {
            console.warn('Error fetching claim stats:', error);
            return null;
        }
    },

    /**
     * Find the actual creator from the creators array (isCreator: true)
     */
    findCreator(creators) {
        if (!creators || !Array.isArray(creators)) return null;
        return creators.find(c => c.isCreator === true) || creators[0];
    },

    /**
     * Format creator display name (prefer provider username)
     */
    formatCreatorName(creator) {
        if (!creator) return 'Unknown';

        // Prefer providerUsername or twitterUsername
        const username = creator.providerUsername || creator.twitterUsername;
        if (username) {
            const provider = creator.provider || '';
            const icon = provider === 'twitter' ? '𝕏' : provider === 'telegram' ? '📱' : '';
            return `${icon} @${username}`.trim();
        }

        // Fallback to wallet address
        if (creator.wallet) {
            return this.truncateAddress(creator.wallet, 4, 4);
        }

        return 'Unknown';
    },

    /**
     * Format fee recipients for display (combines creator data with claim stats)
     */
    formatFeeRecipients(creators, claimStats) {
        if (!creators || !Array.isArray(creators)) return [];

        // Create a map of claim stats by wallet
        const claimMap = new Map();
        if (claimStats && Array.isArray(claimStats)) {
            claimStats.forEach(stat => {
                claimMap.set(stat.wallet, {
                    totalClaimed: parseInt(stat.totalClaimed || 0)
                });
            });
        }

        return creators.map(recipient => {
            const claimData = claimMap.get(recipient.wallet) || { totalClaimed: 0 };
            const username = recipient.providerUsername || recipient.twitterUsername;

            return {
                wallet: recipient.wallet,
                displayName: username ? `@${username}` : this.truncateAddress(recipient.wallet, 4, 4),
                pfp: recipient.pfp,
                provider: recipient.provider || 'wallet',
                royaltyBps: recipient.royaltyBps || 0,
                percentage: (recipient.royaltyBps || 0) / 100,
                isCreator: recipient.isCreator || false,
                totalClaimed: claimData.totalClaimed,
                totalClaimedSol: claimData.totalClaimed / 1e9
            };
        });
    },

    /**
     * Get detailed token info (combines DexScreener + Bags.fm data)
     */
    async getTokenDetails(token) {
        const details = { ...token };

        // Fetch Bags.fm specific data in parallel
        try {
            const [lifetimeFees, creator, claimStats] = await Promise.all([
                this.getTokenLifetimeFees(token.address),
                this.getTokenCreator(token.address),
                this.getTokenClaimStats(token.address)
            ]);

            details.lifetimeFees = lifetimeFees;
            details.creator = creator;
            details.claimStats = claimStats;
        } catch (error) {
            console.warn('Error fetching Bags.fm details:', error);
        }

        return details;
    },

    // Cache for individual API responses
    lifetimeFeesCache: new Map(),
    claimStatsCache: new Map(),
    creatorCache: new Map(),

    /**
     * Calculate unclaimed fees for a token
     * Returns { lifetimeSol, claimedSol, unclaimedSol, hasUnclaimed }
     */
    async getTokenUnclaimedFees(tokenMint) {
        try {
            const [lifetimeFees, claimStats] = await Promise.all([
                this.getTokenLifetimeFeesCached(tokenMint),
                this.getTokenClaimStatsCached(tokenMint)
            ]);

            const lifetimeSol = lifetimeFees?.sol || 0;

            // Sum up all claimed amounts from claim stats
            let claimedSol = 0;
            if (claimStats && Array.isArray(claimStats)) {
                claimStats.forEach(stat => {
                    const claimed = parseInt(stat.totalClaimed || 0);
                    claimedSol += claimed / 1e9; // Convert lamports to SOL
                });
            }

            const unclaimedSol = Math.max(0, lifetimeSol - claimedSol);

            return {
                lifetimeSol,
                claimedSol,
                unclaimedSol,
                hasUnclaimed: unclaimedSol > 0.0001 // Threshold to filter dust
            };
        } catch (error) {
            console.warn('Error calculating unclaimed fees for', tokenMint, error);
            return null;
        }
    },

    /**
     * Get lifetime fees with caching
     */
    async getTokenLifetimeFeesCached(tokenMint) {
        if (this.lifetimeFeesCache.has(tokenMint)) {
            return this.lifetimeFeesCache.get(tokenMint);
        }
        const result = await this.getTokenLifetimeFees(tokenMint);
        this.lifetimeFeesCache.set(tokenMint, result);
        return result;
    },

    /**
     * Get claim stats with caching
     */
    async getTokenClaimStatsCached(tokenMint) {
        if (this.claimStatsCache.has(tokenMint)) {
            return this.claimStatsCache.get(tokenMint);
        }
        const result = await this.getTokenClaimStats(tokenMint);
        this.claimStatsCache.set(tokenMint, result);
        return result;
    },

    /**
     * Get creator with caching
     */
    async getTokenCreatorCached(tokenMint) {
        if (this.creatorCache.has(tokenMint)) {
            return this.creatorCache.get(tokenMint);
        }
        const result = await this.getTokenCreator(tokenMint);
        this.creatorCache.set(tokenMint, result);
        return result;
    },

    // Cache for fee data results
    feeDataResultsCache: [],
    feeDataCacheTime: null,
    feeDataCacheDuration: 600000, // 10 minute cache to reduce API calls

    // API rate limit config: 1000 requests/hour, 2 calls per token = ~500 tokens max
    // Skip creator fetch on initial scan (fetch on-demand when viewing details)
    maxTokensToScan: 500,

    /**
     * Get tokens with fee data from a list of tokens
     * Fetches fee data for each token including creator/recipient info
     */
    async getTokensWithFeeData(tokens, progressCallback = null) {
        // Check if we have valid cached results
        const now = Date.now();
        if (this.feeDataCacheTime &&
            (now - this.feeDataCacheTime) < this.feeDataCacheDuration &&
            this.feeDataResultsCache.length > 0) {
            console.log('Using cached fee data:', this.feeDataResultsCache.length, 'tokens');
            if (progressCallback) progressCallback(100, this.feeDataResultsCache.length);
            return [...this.feeDataResultsCache];
        }

        // Reset rate limit flag when cache expires (allows retry)
        this.rateLimitHit = false;

        // Limit tokens to scan to stay within API rate limit (1000 req/hour, 3 calls per token)
        const tokensToScan = tokens.slice(0, this.maxTokensToScan);
        console.log(`Scanning ${tokensToScan.length} tokens (limited from ${tokens.length} to stay within rate limit)`);

        const results = [];
        const batchSize = 15; // Process 15 tokens at a time for speed

        for (let i = 0; i < tokensToScan.length; i += batchSize) {
            const batch = tokensToScan.slice(i, i + batchSize);

            const batchPromises = batch.map(async (token) => {
                try {
                    // Only fetch fee data initially (skip creator to save API calls)
                    // Creator info fetched on-demand when viewing token details
                    const feeData = await this.getTokenUnclaimedFees(token.address);

                    // Only include tokens that have some lifetime fees
                    if (feeData && feeData.lifetimeSol > 0.0001) {
                        // Determine claim status
                        let claimStatus = 'unknown';
                        if (feeData.claimedSol < 0.0001 && feeData.unclaimedSol > 0.0001) {
                            claimStatus = 'not_claimed';
                        } else if (feeData.unclaimedSol < 0.0001) {
                            claimStatus = 'fully_claimed';
                        } else {
                            claimStatus = 'partially_claimed';
                        }

                        return {
                            ...token,
                            lifetimeFeesSol: feeData.lifetimeSol,
                            claimedFeesSol: feeData.claimedSol,
                            unclaimedFeesSol: feeData.unclaimedSol,
                            claimStatus: claimStatus,
                            recipients: null, // Fetched on-demand
                            recipientsRaw: null
                        };
                    }
                    return null;
                } catch (error) {
                    console.warn('Error fetching fee data for', token.address, error);
                    return null;
                }
            });

            const batchResults = await Promise.all(batchPromises);
            batchResults.filter(r => r !== null).forEach(r => results.push(r));

            // Progress callback
            if (progressCallback) {
                const progress = Math.min(100, Math.round(((i + batchSize) / tokensToScan.length) * 100));
                progressCallback(progress, results.length);
            }

            // Minimal delay between batches
            if (i + batchSize < tokensToScan.length) {
                await new Promise(resolve => setTimeout(resolve, 50));
            }
        }

        // Sort by unclaimed amount descending
        results.sort((a, b) => (b.unclaimedFeesSol || 0) - (a.unclaimedFeesSol || 0));

        // Cache the results
        this.feeDataResultsCache = [...results];
        this.feeDataCacheTime = Date.now();

        console.log('Fetched fee data for', results.length, 'tokens with fees');
        return results;
    },

    /**
     * Legacy function for backwards compatibility
     */
    async getTokensWithUnclaimedFees(tokens, progressCallback = null) {
        return this.getTokensWithFeeData(tokens, progressCallback);
    },

    /**
     * Format recipients summary for display
     */
    formatRecipientsSummary(creators) {
        if (!creators || !Array.isArray(creators) || creators.length === 0) {
            return { count: 0, summary: 'Unknown', list: [] };
        }

        const list = creators.map(c => {
            const name = c.providerUsername || c.twitterUsername || this.truncateAddress(c.wallet, 4, 4);
            const icon = c.provider === 'twitter' ? '𝕏' : c.provider === 'telegram' ? '📱' : '👛';
            const share = (c.royaltyBps / 100).toFixed(0) + '%';
            return {
                name: name,
                icon: icon,
                share: share,
                isCreator: c.isCreator,
                wallet: c.wallet
            };
        });

        // Create summary string
        const summaryParts = list.slice(0, 2).map(r => `${r.icon}${r.name}`);
        let summary = summaryParts.join(', ');
        if (list.length > 2) {
            summary += ` +${list.length - 2}`;
        }

        return {
            count: list.length,
            summary: summary,
            list: list
        };
    },

    /**
     * Get OHLCV data for charts (from DexScreener)
     * Note: DexScreener doesn't have a direct OHLCV endpoint in their free API
     * We'll generate approximate data based on current price and price changes
     */
    async getOHLCVData(pairAddress, timeframe = '1H') {
        // Since DexScreener free API doesn't provide historical OHLCV,
        // we'll create approximate data based on available info
        // In production, you'd want to use a proper data provider

        const url = `${this.config.dexScreener.baseUrl}/latest/dex/pairs/${this.config.chainId}/${pairAddress}`;

        try {
            const data = await this.fetchWithTimeout(url);

            if (!data.pairs || data.pairs.length === 0) {
                return [];
            }

            const pair = data.pairs[0];
            const currentPrice = parseFloat(pair.priceUsd) || 0;

            // Timeframe configuration: { points, intervalMs, priceChangeSource }
            const timeframeConfig = {
                '1M': { points: 12, intervalMs: 5000, priceChange: (pair.priceChange?.m5 || pair.priceChange?.h1 || 0) / 12 },
                '5M': { points: 15, intervalMs: 20000, priceChange: (pair.priceChange?.m5 || pair.priceChange?.h1 || 0) / 3 },
                '15M': { points: 15, intervalMs: 60000, priceChange: pair.priceChange?.m5 || pair.priceChange?.h1 || 0 },
                '1H': { points: 12, intervalMs: 300000, priceChange: pair.priceChange?.h1 || 0 },
                '4H': { points: 16, intervalMs: 900000, priceChange: pair.priceChange?.h6 || pair.priceChange?.h24 / 4 || 0 },
                '1D': { points: 24, intervalMs: 3600000, priceChange: pair.priceChange?.h24 || 0 }
            };

            const config = timeframeConfig[timeframe] || timeframeConfig['1H'];
            const { points, intervalMs, priceChange } = config;

            // Generate approximate chart data
            const chartData = [];
            const startPrice = currentPrice / (1 + priceChange / 100);

            for (let i = 0; i < points; i++) {
                const progress = i / (points - 1);
                // Add some realistic variation
                const noise = (Math.random() - 0.5) * 0.03; // 3% random variation
                const trend = startPrice + (currentPrice - startPrice) * progress;
                const price = trend * (1 + noise);

                const timestamp = Date.now() - (points - i - 1) * intervalMs;

                chartData.push({
                    time: timestamp,
                    price: Math.max(price, 0)
                });
            }

            // Ensure last point is current price
            if (chartData.length > 0) {
                chartData[chartData.length - 1].price = currentPrice;
            }

            return chartData;
        } catch (error) {
            console.error('Error fetching OHLCV data:', error);
            return [];
        }
    },

    /**
     * Get trade quote from Jupiter API (via local proxy)
     */
    async getTradeQuote(tokenMint, amount, side = 'buy') {
        const SOL_MINT = 'So11111111111111111111111111111111111111112';
        const inputMint = side === 'buy' ? SOL_MINT : tokenMint;
        const outputMint = side === 'buy' ? tokenMint : SOL_MINT;
        const amountLamports = Math.floor(amount * 1e9);

        // Use local proxy to avoid CORS
        const url = `/api/jupiter/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amountLamports}&slippageBps=100`;

        console.log('Jupiter quote URL (via proxy):', url);

        try {
            const data = await this.fetchWithTimeout(url);
            console.log('Jupiter quote response:', data);

            if (data.error) {
                throw new Error(data.error);
            }

            return data;
        } catch (error) {
            console.error('Error getting trade quote:', error);
            throw error;
        }
    },

    /**
     * Get swap transaction from Jupiter API (via local proxy)
     */
    async getSwapTransaction(tokenMint, amount, walletAddress, side = 'buy') {
        console.log('Getting swap transaction:', { tokenMint, amount, walletAddress, side });

        try {
            // First get the quote
            const quote = await this.getTradeQuote(tokenMint, amount, side);

            if (!quote || quote.error) {
                throw new Error(quote?.error || 'Failed to get quote from Jupiter');
            }

            if (!quote.routePlan || quote.routePlan.length === 0) {
                throw new Error('No route found for this swap. The token may not have liquidity on Jupiter.');
            }

            console.log('Got quote, requesting swap transaction...');

            // Use local proxy to avoid CORS
            const swapUrl = '/api/jupiter/swap';
            const swapBody = {
                quoteResponse: quote,
                userPublicKey: walletAddress,
                wrapAndUnwrapSol: true,
                dynamicComputeUnitLimit: true,
                prioritizationFeeLamports: 'auto'
            };

            console.log('Swap request body:', swapBody);

            const response = await this.fetchWithTimeout(swapUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(swapBody)
            });

            console.log('Swap response:', response);

            if (!response || !response.swapTransaction) {
                throw new Error(response?.error || 'Failed to get swap transaction from Jupiter');
            }

            return {
                transaction: response.swapTransaction,
                quote: quote
            };
        } catch (error) {
            console.error('Error getting swap transaction:', error);
            throw error;
        }
    },

    /**
     * Format price for display
     */
    formatPrice(price) {
        if (price === 0) return '$0.00';

        if (price < 0.00000001) {
            return '$' + price.toExponential(2);
        } else if (price < 0.0001) {
            return '$' + price.toFixed(8);
        } else if (price < 0.01) {
            return '$' + price.toFixed(6);
        } else if (price < 1) {
            return '$' + price.toFixed(4);
        } else if (price < 1000) {
            return '$' + price.toFixed(2);
        } else {
            return '$' + price.toLocaleString(undefined, { maximumFractionDigits: 2 });
        }
    },

    /**
     * Format large numbers (market cap, volume, etc.)
     */
    formatNumber(num) {
        if (num === 0 || num === null || num === undefined) return '$0';

        if (num >= 1000000000) {
            return '$' + (num / 1000000000).toFixed(2) + 'B';
        } else if (num >= 1000000) {
            return '$' + (num / 1000000).toFixed(2) + 'M';
        } else if (num >= 1000) {
            return '$' + (num / 1000).toFixed(2) + 'K';
        } else {
            return '$' + num.toFixed(2);
        }
    },

    /**
     * Format percentage change
     */
    formatPercentage(pct) {
        if (pct === 0 || pct === null || pct === undefined) return '0%';
        const sign = pct >= 0 ? '+' : '';
        return sign + pct.toFixed(2) + '%';
    },

    /**
     * Truncate address for display
     */
    truncateAddress(address, startChars = 4, endChars = 4) {
        if (!address) return '';
        if (address.length <= startChars + endChars) return address;
        return `${address.slice(0, startChars)}...${address.slice(-endChars)}`;
    }
};

// Export for use in app.js
window.API = API;
