/**
 * BAGS INDEX - Main Application
 * Windows 98 styled crypto token explorer
 */

const App = {
    // Application state
    state: {
        currentTab: 'trending',
        tokens: {
            trending: [],
            new: [],
            unclaimed: []
        },
        unclaimedLoading: false,
        unclaimedProgress: 0,
        claimFilter: 'all', // 'all', 'unclaimed', 'partiallyClaimed', 'fullyClaimed'
        selectedToken: null,
        searchQuery: '',
        sortBy: 'marketCap',
        sortDirection: 'desc', // 'asc' or 'desc'
        showSortIndicator: false, // Don't show sort indicator until user clicks
        isLoading: false,
        isInitialLoad: true, // Track if this is the first load
        error: null,
        refreshInterval: null,
        chart: null,
        // Pagination
        currentPage: 1,
        tokensPerPage: 100,
        // Wallet
        wallet: null,
        walletAddress: null,
        tradeSide: 'buy', // 'buy' or 'sell'
        // Launch token
        launchImageData: null,
        isLaunching: false
    },

    // Configuration
    config: {
        refreshInterval: 15000, // 15 seconds
        animateProgress: true
    },

    /**
     * Initialize the application
     */
    async init() {
        console.log('Initializing Bags Index...');

        // Set up event listeners
        this.setupEventListeners();

        // Update taskbar time
        this.updateTrayTime();
        setInterval(() => this.updateTrayTime(), 1000);

        // Initial data load
        await this.loadAllData();

        // Start auto-refresh
        this.startAutoRefresh();

        console.log('Bags Index initialized!');
    },

    /**
     * Set up all event listeners
     */
    setupEventListeners() {
        // Tab switching
        document.querySelectorAll('[role="tab"]').forEach(tab => {
            tab.addEventListener('click', (e) => {
                e.preventDefault();
                const tabName = tab.getAttribute('data-tab');
                this.switchTab(tabName);
            });
        });

        // Search input
        const searchInput = document.getElementById('searchInput');
        searchInput.addEventListener('input', (e) => {
            this.state.searchQuery = e.target.value;
            this.renderTokenTable();
        });

        // Sort select
        const sortSelect = document.getElementById('sortSelect');
        sortSelect.addEventListener('change', (e) => {
            this.state.sortBy = e.target.value;
            this.state.sortDirection = 'desc'; // Reset to desc when changing sort field
            this.state.showSortIndicator = true; // Show indicator when user selects
            this.renderTokenTable();
            this.updateSortIndicators();
        });

        // Claim filter select (for unclaimed tab)
        const claimFilter = document.getElementById('claimFilter');
        claimFilter.addEventListener('change', (e) => {
            this.state.claimFilter = e.target.value;
            this.state.currentPage = 1; // Reset to page 1
            this.renderTokenTable();
        });

        // Clickable column headers for sorting
        this.setupColumnSorting();

        // Reset filters button (# column)
        document.getElementById('resetFiltersBtn').addEventListener('click', () => {
            this.resetFilters();
        });

        // Pagination buttons
        document.getElementById('prevPage').addEventListener('click', () => {
            if (this.state.currentPage > 1) {
                this.state.currentPage--;
                this.renderTokenTable();
            }
        });

        document.getElementById('nextPage').addEventListener('click', () => {
            const tokens = this.getFilteredTokens();
            const totalPages = Math.ceil(tokens.length / this.state.tokensPerPage);
            if (this.state.currentPage < totalPages) {
                this.state.currentPage++;
                this.renderTokenTable();
            }
        });

        // Refresh button
        const refreshBtn = document.getElementById('refreshBtn');
        refreshBtn.addEventListener('click', () => {
            this.loadCurrentTabData();
        });

        // Add Token button and modal
        document.getElementById('addTokenBtn').addEventListener('click', () => {
            const modal = document.getElementById('addTokenModal');
            modal.style.display = modal.style.display === 'none' ? 'block' : 'none';
        });

        document.getElementById('cancelAddToken').addEventListener('click', () => {
            document.getElementById('addTokenModal').style.display = 'none';
            document.getElementById('tokenAddressInput').value = '';
        });

        document.getElementById('confirmAddToken').addEventListener('click', () => {
            this.addCustomTokens();
        });

        document.getElementById('tokenAddressInput').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.addCustomTokens();
            }
        });

        // Modal close buttons
        document.getElementById('closeModal').addEventListener('click', () => this.closeModal());
        document.getElementById('closModalBtn').addEventListener('click', () => this.closeModal());
        document.getElementById('modalOverlay').addEventListener('click', () => this.closeModal());

        // Copy contract button
        document.getElementById('copyContract').addEventListener('click', () => {
            this.copyToClipboard(document.getElementById('modalContract').value);
        });

        // Copy creator wallet button
        document.getElementById('copyCreatorWallet').addEventListener('click', () => {
            const wallet = document.getElementById('modalCreatorWallet').getAttribute('data-wallet');
            if (wallet) {
                this.copyToClipboard(wallet, document.getElementById('copyCreatorWallet'));
            }
        });

        // Copy ticker contract button
        document.getElementById('copyTickerContract').addEventListener('click', () => {
            const contract = document.getElementById('tickerContract').textContent;
            this.copyToClipboard(contract, document.getElementById('copyTickerContract'));
        });

        // Also allow clicking on the contract code itself to copy
        document.getElementById('tickerContract').addEventListener('click', () => {
            const contract = document.getElementById('tickerContract').textContent;
            this.copyToClipboard(contract, document.getElementById('copyTickerContract'));
        });

        // Chart timeframe tabs
        document.querySelectorAll('.chart-tab').forEach(tab => {
            tab.addEventListener('click', (e) => {
                const timeframe = e.target.getAttribute('data-timeframe');
                this.switchChartTimeframe(timeframe);
            });
        });

        // DexScreener button
        document.getElementById('openDexScreener').addEventListener('click', () => {
            if (this.state.selectedToken?.url) {
                window.open(this.state.selectedToken.url, '_blank');
            }
        });

        // Bags.fm button
        document.getElementById('openBagsFm').addEventListener('click', () => {
            if (this.state.selectedToken?.address) {
                window.open(`https://bags.fm/${this.state.selectedToken.address}`, '_blank');
            }
        });

        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.closeModal();
            }
        });

        // Wallet connection
        document.getElementById('connectWalletBtn').addEventListener('click', () => {
            this.connectWallet();
        });

        document.getElementById('disconnectWalletBtn').addEventListener('click', () => {
            this.disconnectWallet();
        });

        document.getElementById('modalConnectWallet').addEventListener('click', () => {
            this.connectWallet();
        });

        // Trade tabs
        document.querySelectorAll('.trade-tab').forEach(tab => {
            tab.addEventListener('click', (e) => {
                this.switchTradeSide(e.target.getAttribute('data-side'));
            });
        });

        // Trade amount input
        document.getElementById('tradeAmount').addEventListener('input', (e) => {
            this.updateTradeEstimate(e.target.value);
        });

        // Execute trade button
        document.getElementById('executeTradeBtn').addEventListener('click', () => {
            this.executeTrade();
        });

        // Check if wallet is already connected
        this.checkExistingWallet();

        // Launch Token event listeners
        this.setupLaunchEventListeners();
    },

    /**
     * Set up launch token event listeners
     */
    setupLaunchEventListeners() {
        // Image preview
        const tokenImage = document.getElementById('tokenImage');
        tokenImage.addEventListener('change', (e) => {
            this.handleImageUpload(e);
        });

        // Launch wallet connection
        document.getElementById('launchConnectWallet').addEventListener('click', () => {
            this.connectWallet().then(() => this.updateLaunchWalletUI());
        });

        document.getElementById('launchDisconnectWallet').addEventListener('click', () => {
            this.disconnectWallet().then(() => this.updateLaunchWalletUI());
        });

        // Launch button
        document.getElementById('launchTokenBtn').addEventListener('click', () => {
            this.launchToken();
        });

        // Copy launched address
        document.getElementById('copyLaunchedAddress').addEventListener('click', () => {
            const address = document.getElementById('launchedTokenAddress').textContent;
            this.copyToClipboard(address, document.getElementById('copyLaunchedAddress'));
        });

        // View launched token buttons
        document.getElementById('viewOnBags').addEventListener('click', () => {
            const address = document.getElementById('launchedTokenAddress').textContent;
            window.open(`https://bags.fm/${address}`, '_blank');
        });

        document.getElementById('viewOnDex').addEventListener('click', () => {
            const address = document.getElementById('launchedTokenAddress').textContent;
            window.open(`https://dexscreener.com/solana/${address}`, '_blank');
        });

        document.getElementById('launchAnother').addEventListener('click', () => {
            this.resetLaunchForm();
        });

        // Form validation - enable launch button when form is valid
        ['tokenName', 'tokenSymbol', 'tokenDescription', 'tokenImage'].forEach(id => {
            const el = document.getElementById(id);
            el.addEventListener('input', () => this.validateLaunchForm());
            el.addEventListener('change', () => this.validateLaunchForm());
        });
    },

    /**
     * Check if wallet is already connected
     */
    async checkExistingWallet() {
        if (window.solana && window.solana.isPhantom) {
            try {
                const response = await window.solana.connect({ onlyIfTrusted: true });
                this.state.wallet = window.solana;
                this.state.walletAddress = response.publicKey.toString();
                this.updateWalletUI();
            } catch (error) {
                // Not connected, that's fine
            }
        }
    },

    /**
     * Connect wallet (Phantom)
     */
    async connectWallet() {
        try {
            // Check if Phantom is installed
            if (!window.solana || !window.solana.isPhantom) {
                alert('Please install Phantom wallet!\n\nhttps://phantom.app/');
                window.open('https://phantom.app/', '_blank');
                return;
            }

            const response = await window.solana.connect();
            this.state.wallet = window.solana;
            this.state.walletAddress = response.publicKey.toString();
            this.updateWalletUI();

            console.log('Wallet connected:', this.state.walletAddress);
        } catch (error) {
            console.error('Wallet connection failed:', error);
            alert('Failed to connect wallet: ' + error.message);
        }
    },

    /**
     * Disconnect wallet
     */
    async disconnectWallet() {
        try {
            if (window.solana) {
                await window.solana.disconnect();
            }
            this.state.wallet = null;
            this.state.walletAddress = null;
            this.updateWalletUI();
        } catch (error) {
            console.error('Wallet disconnect failed:', error);
        }
    },

    /**
     * Update wallet UI
     */
    updateWalletUI() {
        const connectBtn = document.getElementById('connectWalletBtn');
        const connectedDiv = document.getElementById('walletConnected');
        const addressSpan = document.getElementById('walletAddress');
        const tradeNotConnected = document.getElementById('tradeNotConnected');
        const tradeConnected = document.getElementById('tradeConnected');

        if (this.state.walletAddress) {
            connectBtn.style.display = 'none';
            connectedDiv.style.display = 'flex';
            addressSpan.textContent = API.truncateAddress(this.state.walletAddress, 4, 4);
            addressSpan.title = this.state.walletAddress;

            if (tradeNotConnected) tradeNotConnected.style.display = 'none';
            if (tradeConnected) tradeConnected.style.display = 'block';
        } else {
            connectBtn.style.display = 'block';
            connectedDiv.style.display = 'none';

            if (tradeNotConnected) tradeNotConnected.style.display = 'block';
            if (tradeConnected) tradeConnected.style.display = 'none';
        }
    },

    /**
     * Switch trade side (buy/sell)
     */
    switchTradeSide(side) {
        this.state.tradeSide = side;

        // Update tabs
        document.querySelectorAll('.trade-tab').forEach(tab => {
            tab.classList.toggle('active', tab.getAttribute('data-side') === side);
        });

        // Update button
        const btn = document.getElementById('executeTradeBtn');
        btn.textContent = side === 'buy' ? 'Buy Token' : 'Sell Token';
        btn.classList.toggle('sell', side === 'sell');

        // Update estimate
        this.updateTradeEstimate(document.getElementById('tradeAmount').value);
    },

    /**
     * Update trade estimate (with debounce for API calls)
     */
    updateTradeEstimate(amount) {
        const token = this.state.selectedToken;
        const estimatedEl = document.getElementById('estimatedTokens');

        if (!token || !amount || isNaN(amount) || parseFloat(amount) <= 0) {
            estimatedEl.textContent = '0';
            return;
        }

        const solAmount = parseFloat(amount);

        // Show quick estimate first (based on current price)
        const solPrice = 200; // Approximate SOL price in USD
        const tokenPrice = token.price || 0.000001;
        let quickEstimate;
        if (this.state.tradeSide === 'buy') {
            quickEstimate = (solAmount * solPrice) / tokenPrice;
        } else {
            quickEstimate = solAmount * tokenPrice / solPrice;
        }

        estimatedEl.textContent = this.formatTokenAmount(quickEstimate) + ' (est)';

        // Debounce the API call
        clearTimeout(this.quoteTimeout);
        this.quoteTimeout = setTimeout(async () => {
            try {
                const quote = await API.getTradeQuote(token.address, solAmount, this.state.tradeSide);
                if (quote && quote.outAmount) {
                    // Jupiter returns amount in smallest unit, convert based on decimals
                    const decimals = quote.outputMint === 'So11111111111111111111111111111111111111112' ? 9 : 6;
                    const actualAmount = parseInt(quote.outAmount) / Math.pow(10, decimals);
                    estimatedEl.textContent = this.formatTokenAmount(actualAmount);
                }
            } catch (error) {
                // Keep the quick estimate if API fails
                console.warn('Quote fetch failed, using estimate');
            }
        }, 500);
    },

    /**
     * Format token amount for display
     */
    formatTokenAmount(amount) {
        if (amount > 1000000000) return (amount / 1000000000).toFixed(2) + 'B';
        if (amount > 1000000) return (amount / 1000000).toFixed(2) + 'M';
        if (amount > 1000) return (amount / 1000).toFixed(2) + 'K';
        return amount.toFixed(2);
    },

    /**
     * Execute trade directly via Phantom wallet
     */
    async executeTrade() {
        if (!this.state.walletAddress) {
            alert('Please connect your wallet first');
            return;
        }

        const phantom = window.solana;
        if (!phantom || !phantom.isPhantom) {
            alert('Phantom wallet not found. Please install Phantom.');
            return;
        }

        const token = this.state.selectedToken;
        if (!token) {
            alert('No token selected');
            return;
        }

        const amount = parseFloat(document.getElementById('tradeAmount').value);
        if (!amount || amount <= 0) {
            alert('Please enter a valid amount');
            return;
        }

        const side = this.state.tradeSide;
        const executeBtn = document.getElementById('executeTradeBtn');
        const originalBtnText = executeBtn.textContent;

        try {
            // Update button to show loading
            executeBtn.disabled = true;
            executeBtn.textContent = 'Getting quote...';

            // Get swap transaction from Jupiter API
            const swapResponse = await API.getSwapTransaction(
                token.address,
                amount,
                this.state.walletAddress,
                side
            );

            if (!swapResponse || !swapResponse.transaction) {
                throw new Error('Failed to get swap transaction');
            }

            executeBtn.textContent = 'Opening Phantom...';

            // Decode the base64 transaction
            const transactionBuffer = Uint8Array.from(
                atob(swapResponse.transaction),
                c => c.charCodeAt(0)
            );

            // Deserialize the versioned transaction
            const transaction = solanaWeb3.VersionedTransaction.deserialize(transactionBuffer);

            // Sign and send with Phantom - this opens Phantom popup
            const { signature } = await phantom.signAndSendTransaction(transaction);

            // Success!
            executeBtn.textContent = 'Success!';

            const explorerUrl = `https://solscan.io/tx/${signature}`;
            setTimeout(() => {
                const viewTx = confirm(
                    `Transaction submitted!\n\n` +
                    `Signature: ${signature.slice(0, 20)}...\n\n` +
                    `View on Solscan?`
                );

                if (viewTx) {
                    window.open(explorerUrl, '_blank');
                }
            }, 100);

            // Reset form
            document.getElementById('tradeAmount').value = '';
            document.getElementById('estimatedTokens').textContent = '0';

        } catch (error) {
            console.error('Trade execution failed:', error);

            let errorMessage = error.message || 'Unknown error';

            // Handle common errors
            if (error.code === 4001 || errorMessage.includes('User rejected')) {
                errorMessage = 'Transaction cancelled';
            } else if (errorMessage.includes('insufficient')) {
                errorMessage = 'Insufficient balance';
            } else if (errorMessage.includes('No route found') || errorMessage.includes('Could not find any route')) {
                errorMessage = 'No liquidity available for this trade. Try a smaller amount.';
            }

            alert(`Trade failed: ${errorMessage}`);
        } finally {
            executeBtn.disabled = false;
            executeBtn.textContent = originalBtnText;
        }
    },

    /**
     * Setup clickable column headers for sorting
     */
    setupColumnSorting() {
        const columnMap = {
            'col-price': 'price',
            'col-change': 'priceChange',
            'col-mcap': 'marketCap',
            'col-volume': 'volume',
            'col-liquidity': 'liquidity',
            'col-age': 'age'
        };

        Object.entries(columnMap).forEach(([className, sortField]) => {
            const th = document.querySelector(`.${className}`);
            if (th) {
                th.style.cursor = 'pointer';
                th.addEventListener('click', () => {
                    this.toggleSort(sortField);
                });
            }
        });
    },

    /**
     * Toggle sort direction or change sort field
     */
    toggleSort(field) {
        if (this.state.sortBy === field && this.state.showSortIndicator) {
            // Toggle direction if already sorting by this field
            this.state.sortDirection = this.state.sortDirection === 'desc' ? 'asc' : 'desc';
        } else {
            // New field, default to desc
            this.state.sortBy = field;
            this.state.sortDirection = 'desc';
        }

        // Show sort indicator when user explicitly clicks
        this.state.showSortIndicator = true;

        // Update the select dropdown to match
        const sortSelect = document.getElementById('sortSelect');
        if (sortSelect.querySelector(`option[value="${field}"]`)) {
            sortSelect.value = field;
        }

        this.renderTokenTable();
        this.updateSortIndicators();
    },

    /**
     * Add custom token addresses
     */
    async addCustomTokens() {
        const input = document.getElementById('tokenAddressInput');
        const addresses = input.value.split(',').map(a => a.trim()).filter(a => a.length > 0);

        if (addresses.length === 0) {
            alert('Please enter at least one token address');
            return;
        }

        // Validate addresses end with BAGS
        const validAddresses = addresses.filter(a => a.toUpperCase().endsWith('BAGS'));
        if (validAddresses.length === 0) {
            alert('Token addresses must end with BAGS');
            return;
        }

        // Close modal and clear input
        document.getElementById('addTokenModal').style.display = 'none';
        input.value = '';

        // Show loading
        this.setLoading(true);
        this.state.isInitialLoad = true;

        try {
            // Fetch token data from DexScreener
            const pairs = await API.getTokensByAddresses(validAddresses);

            if (pairs.length === 0) {
                alert('No tokens found for the provided addresses. They may not be trading on DexScreener yet.');
                return;
            }

            // Normalize and add to existing tokens
            const newTokens = API.normalizeTokenData(pairs);

            // Add to bonded tokens (avoid duplicates)
            const existingAddresses = new Set(this.state.tokens.bonded.map(t => t.address.toLowerCase()));
            let addedCount = 0;

            newTokens.forEach(token => {
                if (!existingAddresses.has(token.address.toLowerCase())) {
                    this.state.tokens.bonded.push(token);
                    existingAddresses.add(token.address.toLowerCase());
                    addedCount++;
                }
            });

            // Re-sort and update other tabs
            this.state.tokens.bonded.sort((a, b) => (b.marketCap || 0) - (a.marketCap || 0));
            this.state.tokens.trending = [...this.state.tokens.bonded].sort((a, b) =>
                (b.volume24h || 0) - (a.volume24h || 0)
            );
            this.state.tokens.new = [...this.state.tokens.bonded].sort((a, b) =>
                (b.createdAt || 0) - (a.createdAt || 0)
            );

            this.renderTokenTable();
            this.updateStatus();

            if (addedCount > 0) {
                console.log(`Added ${addedCount} new token(s)`);
            } else {
                alert('Token(s) already in the list');
            }
        } catch (error) {
            console.error('Error adding tokens:', error);
            alert('Error fetching token data: ' + error.message);
        } finally {
            this.state.isInitialLoad = false;
            this.setLoading(false);
        }
    },

    /**
     * Reset all filters to default
     */
    resetFilters() {
        this.state.searchQuery = '';
        this.state.sortBy = 'marketCap';
        this.state.sortDirection = 'desc';
        this.state.showSortIndicator = false; // Hide sort indicator
        this.state.currentPage = 1;

        // Update UI
        document.getElementById('searchInput').value = '';
        document.getElementById('sortSelect').value = 'marketCap';

        // Clear all sort indicators from headers
        this.clearSortIndicators();

        this.renderTokenTable();
    },

    /**
     * Clear all sort indicators from table headers
     */
    clearSortIndicators() {
        document.querySelectorAll('.token-table th').forEach(th => {
            th.classList.remove('sorted');
            // Remove arrow indicators
            th.textContent = th.textContent.replace(/ [▲▼]$/, '');
        });
    },

    /**
     * Get filtered and sorted tokens for current tab
     */
    getFilteredTokens() {
        let tokens = this.state.tokens[this.state.currentTab] || [];

        // Apply search filter
        if (this.state.searchQuery) {
            const query = this.state.searchQuery.toLowerCase();
            tokens = tokens.filter(token =>
                token.name.toLowerCase().includes(query) ||
                token.symbol.toLowerCase().includes(query) ||
                token.address.toLowerCase().includes(query)
            );
        }

        // Apply claim filter (only for unclaimed tab)
        if (this.state.currentTab === 'unclaimed' && this.state.claimFilter !== 'all') {
            tokens = tokens.filter(token => {
                const lifetime = token.lifetimeFeesSol || 0;
                const claimed = token.claimedFeesSol || 0;
                const unclaimed = token.unclaimedFeesSol || 0;

                switch (this.state.claimFilter) {
                    case 'unclaimed':
                        // Zero claimed, has unclaimed fees
                        return claimed < 0.0001 && unclaimed > 0.0001;
                    case 'partiallyClaimed':
                        // Some claimed but still has unclaimed
                        return claimed > 0.0001 && unclaimed > 0.0001;
                    case 'fullyClaimed':
                        // All claimed (no unclaimed left)
                        return unclaimed < 0.0001 && lifetime > 0.0001;
                    default:
                        return true;
                }
            });
        }

        // Apply sorting
        tokens = this.sortTokens(tokens, this.state.sortBy);

        return tokens;
    },

    /**
     * Update sort indicators in table headers
     */
    updateSortIndicators() {
        // Don't show indicators if showSortIndicator is false
        if (!this.state.showSortIndicator) {
            this.clearSortIndicators();
            return;
        }

        const columnMap = {
            'col-price': 'price',
            'col-change': 'priceChange',
            'col-mcap': 'marketCap',
            'col-volume': 'volume',
            'col-liquidity': 'liquidity',
            'col-age': 'age'
        };

        const arrow = this.state.sortDirection === 'desc' ? ' ▼' : ' ▲';

        Object.entries(columnMap).forEach(([className, sortField]) => {
            const th = document.querySelector(`.${className}`);
            if (th) {
                // Get base text (without any existing arrows)
                let baseText = th.textContent.replace(/ [▲▼]$/, '');

                if (this.state.sortBy === sortField) {
                    th.textContent = baseText + arrow;
                    th.classList.add('sorted');
                } else {
                    th.textContent = baseText;
                    th.classList.remove('sorted');
                }
            }
        });
    },

    /**
     * Switch between tabs
     */
    switchTab(tabName) {
        this.state.currentTab = tabName;
        this.state.currentPage = 1; // Reset to page 1

        // Update tab UI
        document.querySelectorAll('[role="tab"]').forEach(tab => {
            tab.setAttribute('aria-selected', tab.getAttribute('data-tab') === tabName);
        });

        // Handle launch tab separately
        if (tabName === 'launch') {
            this.showLaunchTab();
            return;
        }

        // Hide launch container, show normal UI
        document.getElementById('launchTokenContainer').style.display = 'none';
        document.querySelector('.toolbar').style.display = 'flex';
        document.getElementById('tableContainer').style.display = 'block';
        document.getElementById('pagination').style.display = 'flex';

        // Set default sorting based on tab
        const tabDefaults = {
            trending: { sortBy: 'volume', sortDirection: 'desc' },
            new: { sortBy: 'age', sortDirection: 'desc' },
            unclaimed: { sortBy: 'unclaimed', sortDirection: 'desc' }
        };

        const defaults = tabDefaults[tabName] || tabDefaults.trending;
        this.state.sortBy = defaults.sortBy;
        this.state.sortDirection = defaults.sortDirection;
        this.state.showSortIndicator = false; // Don't show indicator on tab switch

        // Update dropdown to match
        document.getElementById('sortSelect').value = defaults.sortBy;

        // Clear sort indicators
        this.clearSortIndicators();

        // Show/hide claim filter based on tab
        const claimFilterRow = document.getElementById('claimFilterRow');
        if (tabName === 'unclaimed') {
            claimFilterRow.style.display = 'flex';
        } else {
            claimFilterRow.style.display = 'none';
        }

        // Render the appropriate token list
        this.renderTokenTable();

        // Load data if not already loaded
        if (this.state.tokens[tabName].length === 0) {
            this.loadCurrentTabData();
        }
    },

    /**
     * Show the launch token tab
     */
    showLaunchTab() {
        // Hide normal token table UI
        document.querySelector('.toolbar').style.display = 'none';
        document.getElementById('tableContainer').style.display = 'none';
        document.getElementById('pagination').style.display = 'none';
        document.getElementById('loadingIndicator').style.display = 'none';
        document.getElementById('noResults').style.display = 'none';
        document.getElementById('errorDisplay').style.display = 'none';
        document.getElementById('claimFilterRow').style.display = 'none';

        // Show launch container
        document.getElementById('launchTokenContainer').style.display = 'block';
    },

    /**
     * Load data for current tab
     */
    async loadCurrentTabData() {
        // Special handling for unclaimed tab
        if (this.state.currentTab === 'unclaimed') {
            await this.loadUnclaimedFeesData();
            return;
        }

        this.setLoading(true);

        try {
            let tokens;
            switch (this.state.currentTab) {
                case 'new':
                    tokens = await API.getNewTokens();
                    break;
                case 'trending':
                default:
                    tokens = await API.getTrendingTokens();
                    break;
            }

            this.state.tokens[this.state.currentTab] = tokens;
            this.state.error = null;
            this.renderTokenTable();
            this.updateStatus();
        } catch (error) {
            console.error('Error loading data:', error);
            this.state.error = error.message;
            this.showError(error.message);
        } finally {
            this.setLoading(false);
        }
    },

    /**
     * Load unclaimed fees data
     */
    async loadUnclaimedFeesData() {
        this.state.unclaimedLoading = true;
        this.state.unclaimedProgress = 0;
        this.setLoading(true);

        try {
            // First ensure we have tokens loaded
            let allTokens = this.state.tokens.trending;
            if (allTokens.length === 0) {
                allTokens = await API.getBondedTokens();
                this.state.tokens.trending = [...allTokens].sort((a, b) =>
                    (b.volume24h || 0) - (a.volume24h || 0)
                );
            }

            console.log(`Checking ${allTokens.length} tokens for unclaimed fees...`);

            // Update progress UI
            const progressCallback = (progress, found) => {
                this.state.unclaimedProgress = progress;
                document.getElementById('progressBar').style.width = progress + '%';
                // Update loading text to show progress
                const loadingText = document.querySelector('#loadingIndicator p');
                if (loadingText) {
                    loadingText.textContent = `Scanning for unclaimed fees... ${progress}% (${found} found)`;
                }
            };

            // Get tokens with unclaimed fees
            const unclaimedTokens = await API.getTokensWithFeeData(allTokens, progressCallback);

            this.state.tokens.unclaimed = unclaimedTokens;
            this.state.error = null;
            this.renderTokenTable();
            this.updateStatus();

            // Check if rate limited
            if (API.rateLimitHit) {
                const resetTime = API.rateLimitResetTime ? new Date(API.rateLimitResetTime).toLocaleTimeString() : 'soon';
                this.showError(`Bags.fm API rate limit exceeded. Resets at ${resetTime}. Using cached data if available.`);
            }

            console.log(`Found ${unclaimedTokens.length} tokens with fees`);
        } catch (error) {
            console.error('Error loading unclaimed fees:', error);
            this.state.error = error.message;
            this.showError(error.message);
        } finally {
            this.state.unclaimedLoading = false;
            this.setLoading(false);
        }
    },

    /**
     * Load all tab data
     * @param {boolean} showLoading - Whether to show loading indicator (false for background refresh)
     */
    async loadAllData(showLoading = true) {
        const isFirstLoad = this.state.isInitialLoad;

        // Only show loading on initial load
        if (showLoading && isFirstLoad) {
            this.setLoading(true);
        }

        try {
            // Load all tokens (main data source)
            const allTokens = await API.getBondedTokens();

            // Trending: sorted by 24h volume (highest first)
            this.state.tokens.trending = [...allTokens].sort((a, b) =>
                (b.volume24h || 0) - (a.volume24h || 0)
            );

            // New: sorted by creation date (newest first)
            this.state.tokens.new = [...allTokens].sort((a, b) =>
                (b.createdAt || 0) - (a.createdAt || 0)
            );

            this.state.error = null;
            this.state.isInitialLoad = false;
            this.hideError();
            this.renderTokenTable();
            this.updateStatus();
        } catch (error) {
            console.error('Error loading all data:', error);
            // Only show error on initial load
            if (isFirstLoad) {
                this.state.error = error.message;
                this.showError(error.message);
            }
        } finally {
            // Always hide loading after first load completes
            if (isFirstLoad) {
                this.setLoading(false);
            }
        }
    },

    /**
     * Start auto-refresh
     */
    startAutoRefresh() {
        if (this.state.refreshInterval) {
            clearInterval(this.state.refreshInterval);
        }

        this.state.refreshInterval = setInterval(() => {
            // Background refresh - don't show loading indicator
            this.loadAllData(false);
        }, this.config.refreshInterval);

        // Update refresh indicator
        document.getElementById('refreshStatus').textContent = 'Live';
    },

    /**
     * Stop auto-refresh
     */
    stopAutoRefresh() {
        if (this.state.refreshInterval) {
            clearInterval(this.state.refreshInterval);
            this.state.refreshInterval = null;
        }

        document.getElementById('refreshStatus').textContent = 'Paused';
    },

    /**
     * Set loading state
     */
    setLoading(isLoading) {
        this.state.isLoading = isLoading;

        const loadingIndicator = document.getElementById('loadingIndicator');
        const tableContainer = document.getElementById('tableContainer');
        const progressBar = document.getElementById('progressBar');

        if (isLoading) {
            loadingIndicator.style.display = 'flex';
            tableContainer.style.display = 'none';

            // Animate progress bar
            if (this.config.animateProgress) {
                let progress = 0;
                const interval = setInterval(() => {
                    progress += Math.random() * 20;
                    if (progress > 90) progress = 90;
                    progressBar.style.width = progress + '%';

                    if (!this.state.isLoading) {
                        progressBar.style.width = '100%';
                        clearInterval(interval);
                    }
                }, 200);
            }
        } else {
            progressBar.style.width = '100%';
            setTimeout(() => {
                loadingIndicator.style.display = 'none';
                tableContainer.style.display = 'block';
                progressBar.style.width = '0%';
            }, 300);
        }
    },

    /**
     * Update table headers based on current tab
     */
    updateTableHeaders() {
        const thead = document.querySelector('#tokenTable thead tr');
        if (!thead) return;

        if (this.state.currentTab === 'unclaimed') {
            thead.innerHTML = `
                <tr>
                    <th class="col-rank" id="resetFiltersBtn" title="Click to reset filters">#</th>
                    <th class="col-token">Token</th>
                    <th class="col-mcap sortable" data-sort="marketCap">MCap</th>
                    <th class="col-age sortable" data-sort="age">Age</th>
                    <th class="col-lifetime-fees sortable" data-sort="lifetime">Total Earned</th>
                    <th class="col-recipients">Royalties To</th>
                    <th class="col-unclaimed-fees sortable" data-sort="unclaimed">Unclaimed</th>
                    <th class="col-status sortable" data-sort="status">Status</th>
                    <th class="col-actions"></th>
                </tr>
            `;
            // Add click handlers for sortable columns
            thead.querySelectorAll('.sortable').forEach(th => {
                th.style.cursor = 'pointer';
                th.addEventListener('click', () => {
                    const sortField = th.getAttribute('data-sort');
                    this.toggleSort(sortField);
                });
            });
        } else {
            thead.innerHTML = `
                <tr>
                    <th class="col-rank" id="resetFiltersBtn" title="Click to reset filters">#</th>
                    <th class="col-token">Token</th>
                    <th class="col-price">Price</th>
                    <th class="col-change">24h %</th>
                    <th class="col-mcap">Market Cap</th>
                    <th class="col-volume">Volume (24h)</th>
                    <th class="col-chart">Last 7d</th>
                    <th class="col-liquidity">Liquidity</th>
                    <th class="col-age">Age</th>
                    <th class="col-actions"></th>
                </tr>
            `;
        }

        // Re-attach click handler for reset filters
        document.getElementById('resetFiltersBtn').addEventListener('click', () => {
            this.resetFilters();
        });

        // Re-setup column sorting
        this.setupColumnSorting();
    },

    /**
     * Render the token table
     */
    renderTokenTable() {
        const tbody = document.getElementById('tokenTableBody');
        const noResults = document.getElementById('noResults');
        const tableContainer = document.getElementById('tableContainer');
        const pagination = document.getElementById('pagination');

        // Update table headers based on current tab
        this.updateTableHeaders();

        // Get filtered and sorted tokens
        let tokens = this.getFilteredTokens();

        // Update ranks after sorting (before pagination)
        tokens = tokens.map((token, index) => ({ ...token, rank: index + 1 }));

        const totalTokens = tokens.length;
        const totalPages = Math.ceil(totalTokens / this.state.tokensPerPage);

        // Ensure current page is valid
        if (this.state.currentPage > totalPages) {
            this.state.currentPage = Math.max(1, totalPages);
        }

        if (tokens.length === 0) {
            tbody.innerHTML = '';
            tableContainer.style.display = 'none';
            pagination.style.display = 'none';
            noResults.style.display = 'block';
            return;
        }

        noResults.style.display = 'none';
        tableContainer.style.display = 'block';

        // Apply pagination
        const startIndex = (this.state.currentPage - 1) * this.state.tokensPerPage;
        const endIndex = startIndex + this.state.tokensPerPage;
        const paginatedTokens = tokens.slice(startIndex, endIndex);

        // Update pagination UI
        if (totalPages > 1) {
            pagination.style.display = 'flex';
            document.getElementById('currentPage').textContent = this.state.currentPage;
            document.getElementById('totalPages').textContent = totalPages;
            document.getElementById('totalTokens').textContent = totalTokens;
            document.getElementById('prevPage').disabled = this.state.currentPage <= 1;
            document.getElementById('nextPage').disabled = this.state.currentPage >= totalPages;
        } else {
            pagination.style.display = 'none';
        }

        // Render table rows - use different renderer for unclaimed tab
        if (this.state.currentTab === 'unclaimed') {
            tbody.innerHTML = paginatedTokens.map(token => this.renderUnclaimedTokenRow(token)).join('');
        } else {
            tbody.innerHTML = paginatedTokens.map(token => this.renderTokenRow(token)).join('');
        }

        // Add click handlers to rows
        tbody.querySelectorAll('tr').forEach(row => {
            row.addEventListener('click', () => {
                const address = row.getAttribute('data-address');
                const token = tokens.find(t => t.address === address);
                if (token) {
                    this.openTokenModal(token);
                }
            });
        });

        // Add click handlers to copy buttons
        tbody.querySelectorAll('.copy-btn-small').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const address = btn.getAttribute('data-address');
                this.copyToClipboard(address, btn);
            });
        });

        // Add click handlers for chart action buttons
        tbody.querySelectorAll('[data-action="chart"]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const address = btn.getAttribute('data-address');
                const token = tokens.find(t => t.address === address);
                if (token && token.url) {
                    window.open(token.url, '_blank');
                }
            });
        });

        // Add click handlers for bags.fm action buttons
        tbody.querySelectorAll('[data-action="bags"]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const address = btn.getAttribute('data-address');
                if (address) {
                    window.open(`https://bags.fm/${address}`, '_blank');
                }
            });
        });

        // Render sparklines after DOM is updated
        this.renderSparklines(paginatedTokens);

        // Update sort indicators
        this.updateSortIndicators();
    },

    /**
     * Render mini sparkline charts for each token
     */
    renderSparklines(tokens) {
        tokens.forEach(token => {
            const container = document.querySelector(`.sparkline-container[data-address="${token.address}"]`);
            if (!container) return;

            const canvas = container.querySelector('canvas');
            if (!canvas) return;

            const ctx = canvas.getContext('2d');
            const color = container.getAttribute('data-color') || '#16C784';

            // Generate simple sparkline data based on price change
            // In a real app, you'd fetch actual historical data
            const points = this.generateSparklineData(token.priceChange24h);

            this.drawSparkline(ctx, points, color, canvas.width, canvas.height);
        });
    },

    /**
     * Generate sparkline data points based on price change
     */
    generateSparklineData(priceChange) {
        const points = [];
        const numPoints = 20;
        const trend = priceChange >= 0 ? 1 : -1;
        const volatility = Math.min(Math.abs(priceChange) / 10, 5) + 1;

        let value = 50;
        for (let i = 0; i < numPoints; i++) {
            // Add some randomness but maintain overall trend
            const random = (Math.random() - 0.5) * volatility * 2;
            const trendPush = trend * (i / numPoints) * volatility;
            value = Math.max(10, Math.min(90, value + random + trendPush * 0.5));
            points.push(value);
        }

        // Ensure end point reflects the trend
        points[points.length - 1] = priceChange >= 0 ? Math.max(60, points[points.length - 1]) : Math.min(40, points[points.length - 1]);

        return points;
    },

    /**
     * Draw a sparkline on canvas
     */
    drawSparkline(ctx, points, color, width, height) {
        ctx.clearRect(0, 0, width, height);

        if (points.length < 2) return;

        const padding = 2;
        const chartWidth = width - padding * 2;
        const chartHeight = height - padding * 2;

        const min = Math.min(...points);
        const max = Math.max(...points);
        const range = max - min || 1;

        ctx.beginPath();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        points.forEach((point, index) => {
            const x = padding + (index / (points.length - 1)) * chartWidth;
            const y = padding + chartHeight - ((point - min) / range) * chartHeight;

            if (index === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        });

        ctx.stroke();

        // Add subtle gradient fill
        ctx.lineTo(padding + chartWidth, padding + chartHeight);
        ctx.lineTo(padding, padding + chartHeight);
        ctx.closePath();

        const gradient = ctx.createLinearGradient(0, 0, 0, height);
        gradient.addColorStop(0, color + '30');
        gradient.addColorStop(1, color + '05');
        ctx.fillStyle = gradient;
        ctx.fill();
    },

    /**
     * Render a single token row
     */
    renderTokenRow(token) {
        const priceChangeClass = token.priceChange24h >= 0 ? 'price-up' : 'price-down';
        const sparklineColor = token.priceChange24h >= 0 ? '#16C784' : '#EA3943';

        // Rank badge for top 3
        let rankDisplay = token.rank;
        if (token.rank <= 3) {
            rankDisplay = `<span class="rank-badge rank-${token.rank}">${token.rank}</span>`;
        }

        return `
            <tr data-address="${token.address}" data-pair="${token.pairAddress || ''}">
                <td class="col-rank">${rankDisplay}</td>
                <td class="col-token">
                    <div class="token-cell">
                        ${token.image
                ? `<img src="${token.image}" alt="${token.symbol}" class="token-image" onerror="this.src='data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2232%22 height=%2232%22><rect fill=%22%23c0c0c0%22 width=%2232%22 height=%2232%22 rx=%2216%22/><text x=%2216%22 y=%2220%22 text-anchor=%22middle%22 fill=%22%23666%22 font-size=%2212%22>?</text></svg>'">`
                : '<div class="token-image" style="background:#c0c0c0;display:flex;align-items:center;justify-content:center;font-size:12px;color:#666;">?</div>'
            }
                        <div class="token-info">
                            <span class="token-name">${this.escapeHtml(token.name)}</span>
                            <span class="token-symbol-small">${this.escapeHtml(token.symbol)}</span>
                        </div>
                    </div>
                </td>
                <td class="col-price">${API.formatPrice(token.price)}</td>
                <td class="col-change">
                    <span class="${priceChangeClass}">${API.formatPercentage(token.priceChange24h)}</span>
                </td>
                <td class="col-mcap">${API.formatNumber(token.marketCap)}</td>
                <td class="col-volume">${API.formatNumber(token.volume24h)}</td>
                <td class="col-chart">
                    <div class="sparkline-container" data-address="${token.address}" data-color="${sparklineColor}">
                        <canvas width="80" height="32"></canvas>
                    </div>
                </td>
                <td class="col-liquidity">${API.formatNumber(token.liquidity)}</td>
                <td class="col-age">${token.age}</td>
                <td class="col-actions">
                    <div class="action-buttons">
                        <button class="action-btn-mini" data-address="${token.address}" data-action="chart" title="View Chart">📊</button>
                        <button class="action-btn-mini copy-btn-small" data-address="${token.address}" title="Copy Address">📋</button>
                    </div>
                </td>
            </tr>
        `;
    },

    /**
     * Render a token row for the unclaimed fees tab
     */
    renderUnclaimedTokenRow(token) {
        // Format SOL amounts
        const formatSol = (amount) => {
            if (amount >= 1000) return amount.toFixed(1);
            if (amount >= 1) return amount.toFixed(2);
            return amount.toFixed(4);
        };

        // Rank badge for top 3
        let rankDisplay = token.rank;
        if (token.rank <= 3) {
            rankDisplay = `<span class="rank-badge rank-${token.rank}">${token.rank}</span>`;
        }

        // Claim status badge
        let statusBadge = '';
        switch (token.claimStatus) {
            case 'not_claimed':
                statusBadge = '<span class="status-badge status-unclaimed">NOT CLAIMED</span>';
                break;
            case 'partially_claimed':
                statusBadge = '<span class="status-badge status-partial">PARTIAL</span>';
                break;
            case 'fully_claimed':
                statusBadge = '<span class="status-badge status-claimed">CLAIMED</span>';
                break;
            default:
                statusBadge = '<span class="status-badge status-unknown">?</span>';
        }

        // Recipients display (fetched on-demand to save API calls)
        const recipientsSummary = token.recipients?.summary || 'Click to view';

        return `
            <tr data-address="${token.address}" data-pair="${token.pairAddress || ''}">
                <td class="col-rank">${rankDisplay}</td>
                <td class="col-token">
                    <div class="token-cell">
                        ${token.image
                ? `<img src="${token.image}" alt="${token.symbol}" class="token-image" onerror="this.src='data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2232%22 height=%2232%22><rect fill=%22%23c0c0c0%22 width=%2232%22 height=%2232%22 rx=%2216%22/><text x=%2216%22 y=%2220%22 text-anchor=%22middle%22 fill=%22%23666%22 font-size=%2212%22>?</text></svg>'">`
                : '<div class="token-image" style="background:#c0c0c0;display:flex;align-items:center;justify-content:center;font-size:12px;color:#666;">?</div>'
            }
                        <div class="token-info">
                            <span class="token-name">${this.escapeHtml(token.name)}</span>
                            <span class="token-symbol-small">${this.escapeHtml(token.symbol)}</span>
                        </div>
                    </div>
                </td>
                <td class="col-mcap">${API.formatNumber(token.marketCap)}</td>
                <td class="col-age">${token.age || '--'}</td>
                <td class="col-lifetime-fees"><span class="fee-earned">${formatSol(token.lifetimeFeesSol || 0)} SOL</span></td>
                <td class="col-recipients"><span class="recipients-cell" title="${token.recipients?.list?.map(r => r.name + ' ' + r.share).join(', ') || ''}">${recipientsSummary}</span></td>
                <td class="col-unclaimed-fees"><span class="fee-unclaimed">${formatSol(token.unclaimedFeesSol || 0)} SOL</span></td>
                <td class="col-status">${statusBadge}</td>
                <td class="col-actions">
                    <div class="action-buttons">
                        <button class="action-btn-mini" data-address="${token.address}" data-action="chart" title="View on DexScreener">📊</button>
                        <button class="action-btn-mini" data-address="${token.address}" data-action="bags" title="View on Bags.fm">💰</button>
                        <button class="action-btn-mini copy-btn-small" data-address="${token.address}" title="Copy Address">📋</button>
                    </div>
                </td>
            </tr>
        `;
    },

    /**
     * Sort tokens by specified field
     */
    sortTokens(tokens, sortBy) {
        const direction = this.state.sortDirection === 'asc' ? 1 : -1;

        return [...tokens].sort((a, b) => {
            let comparison = 0;
            switch (sortBy) {
                case 'marketCap':
                    comparison = (b.marketCap || 0) - (a.marketCap || 0);
                    break;
                case 'volume':
                    comparison = (b.volume24h || 0) - (a.volume24h || 0);
                    break;
                case 'price':
                    comparison = (b.price || 0) - (a.price || 0);
                    break;
                case 'priceChange':
                    comparison = (b.priceChange24h || 0) - (a.priceChange24h || 0);
                    break;
                case 'age':
                    comparison = (b.createdAt || 0) - (a.createdAt || 0);
                    break;
                case 'liquidity':
                    comparison = (b.liquidity || 0) - (a.liquidity || 0);
                    break;
                case 'unclaimed':
                    comparison = (b.unclaimedFeesSol || 0) - (a.unclaimedFeesSol || 0);
                    break;
                case 'lifetime':
                    comparison = (b.lifetimeFeesSol || 0) - (a.lifetimeFeesSol || 0);
                    break;
                case 'claimed':
                    comparison = (b.claimedFeesSol || 0) - (a.claimedFeesSol || 0);
                    break;
                case 'status':
                    // Sort by claim status: not_claimed > partially_claimed > fully_claimed
                    const statusOrder = { 'not_claimed': 3, 'partially_claimed': 2, 'fully_claimed': 1, 'unknown': 0 };
                    comparison = (statusOrder[b.claimStatus] || 0) - (statusOrder[a.claimStatus] || 0);
                    break;
                default:
                    comparison = 0;
            }
            // Apply direction (desc is default, so multiply by -1 for asc)
            return direction === 1 ? -comparison : comparison;
        });
    },

    /**
     * Open token detail modal
     */
    async openTokenModal(token) {
        this.state.selectedToken = token;

        // Update modal content
        document.getElementById('modalTitle').textContent = `${token.name} - Details`;
        document.getElementById('modalTokenName').textContent = token.name;
        document.getElementById('modalTokenSymbol').textContent = token.symbol;
        document.getElementById('modalPrice').textContent = API.formatPrice(token.price);

        const priceChangeEl = document.getElementById('modalPriceChange');
        priceChangeEl.textContent = API.formatPercentage(token.priceChange24h);
        priceChangeEl.className = 'price-change ' + (token.priceChange24h >= 0 ? 'price-up' : 'price-down');

        // Token image
        const imgEl = document.getElementById('modalTokenImage');
        if (token.image) {
            imgEl.src = token.image;
            imgEl.style.display = 'block';
        } else {
            imgEl.style.display = 'none';
        }

        // Stats
        document.getElementById('modalMarketCap').textContent = API.formatNumber(token.marketCap);
        document.getElementById('modalVolume').textContent = API.formatNumber(token.volume24h);
        document.getElementById('modalLiquidity').textContent = API.formatNumber(token.liquidity);
        document.getElementById('modalAge').textContent = token.age;
        document.getElementById('modalDex').textContent = token.dex || 'Meteora';

        // Contract
        document.getElementById('modalContract').value = token.address;

        // Social links
        this.renderSocialLinks(token);

        // Show modal
        document.getElementById('tokenModal').style.display = 'block';
        document.getElementById('modalOverlay').style.display = 'block';

        // Update wallet UI in modal
        this.updateWalletUI();

        // Reset trade form
        document.getElementById('tradeAmount').value = '';
        document.getElementById('estimatedTokens').textContent = '0';
        this.switchTradeSide('buy');

        // Load chart
        await this.loadChart(token, '1H');

        // Load Bags.fm rewards data
        this.loadRewardsData(token);
    },

    /**
     * Render social links
     */
    renderSocialLinks(token) {
        const container = document.getElementById('socialLinks');
        let links = [];

        // Add websites
        if (token.websites && token.websites.length > 0) {
            token.websites.forEach(site => {
                links.push(`<a href="${site.url}" target="_blank" class="social-link">🌐 Website</a>`);
            });
        }

        // Add socials
        if (token.socials && token.socials.length > 0) {
            token.socials.forEach(social => {
                let icon = '🔗';
                if (social.type === 'twitter') icon = '🐦';
                else if (social.type === 'telegram') icon = '💬';
                else if (social.type === 'discord') icon = '💭';

                links.push(`<a href="${social.url}" target="_blank" class="social-link">${icon} ${social.type}</a>`);
            });
        }

        if (links.length === 0) {
            links.push('<span style="color:#666;">No social links available</span>');
        }

        container.innerHTML = links.join('');
    },

    /**
     * Load rewards data from Bags.fm
     */
    async loadRewardsData(token) {
        const feesEl = document.getElementById('modalLifetimeFees');
        const creatorEl = document.getElementById('modalCreator');
        const creatorWalletEl = document.getElementById('modalCreatorWallet');
        const claimStatsEl = document.getElementById('modalClaimStats');

        // Reset loading states
        feesEl.textContent = 'Loading...';
        creatorEl.textContent = 'Loading...';
        creatorWalletEl.textContent = '--';
        creatorWalletEl.removeAttribute('data-wallet');
        claimStatsEl.innerHTML = '<p class="loading-text">Loading fee recipients...</p>';

        // Fetch all data in parallel
        const [fees, creators, claimStats] = await Promise.all([
            API.getTokenLifetimeFees(token.address).catch(() => null),
            API.getTokenCreator(token.address).catch(() => null),
            API.getTokenClaimStats(token.address).catch(() => null)
        ]);

        // Display lifetime fees (earnings)
        if (fees && fees.sol !== undefined) {
            feesEl.textContent = `${fees.sol.toFixed(4)} SOL`;
        } else {
            feesEl.textContent = '--';
        }

        // Find and display the actual creator (isCreator: true)
        const actualCreator = API.findCreator(creators);
        if (actualCreator) {
            creatorEl.textContent = API.formatCreatorName(actualCreator);
            if (actualCreator.wallet) {
                creatorWalletEl.textContent = API.truncateAddress(actualCreator.wallet, 6, 6);
                creatorWalletEl.setAttribute('data-wallet', actualCreator.wallet);
                creatorWalletEl.title = actualCreator.wallet;
            }
        } else {
            creatorEl.textContent = 'Unknown';
            creatorWalletEl.textContent = '--';
        }

        // Display fee recipients (combines creator data with claim stats)
        this.renderFeeRecipients(creators, claimStats);
    },

    /**
     * Render fee recipients table
     */
    renderFeeRecipients(creators, claimStats) {
        const container = document.getElementById('modalClaimStats');

        if (!creators || creators.length === 0) {
            container.innerHTML = '<p class="no-data">No fee recipients found</p>';
            return;
        }

        const recipients = API.formatFeeRecipients(creators, claimStats);

        if (!recipients || recipients.length === 0) {
            container.innerHTML = '<p class="no-data">No fee recipients found</p>';
            return;
        }

        let html = `
            <table class="claim-stats-table">
                <thead>
                    <tr>
                        <th>Recipient</th>
                        <th>Share</th>
                        <th>Earned</th>
                    </tr>
                </thead>
                <tbody>
        `;

        recipients.forEach(recipient => {
            const providerIcon = recipient.provider === 'twitter' ? '𝕏' :
                recipient.provider === 'telegram' ? '📱' : '👛';
            const creatorBadge = recipient.isCreator ? ' <span class="creator-badge">Creator</span>' : '';
            const earnedDisplay = recipient.totalClaimedSol > 0
                ? `${recipient.totalClaimedSol.toFixed(4)} SOL`
                : '--';

            html += `
                <tr>
                    <td class="claimer-name">
                        ${recipient.pfp ? `<img src="${recipient.pfp}" class="recipient-pfp" alt="">` : `<span class="provider-icon">${providerIcon}</span>`}
                        <span title="${recipient.wallet}">${recipient.displayName}${creatorBadge}</span>
                    </td>
                    <td class="claimer-share">${recipient.percentage.toFixed(2)}%</td>
                    <td class="claimer-claimed">${earnedDisplay}</td>
                </tr>
            `;
        });

        html += '</tbody></table>';
        container.innerHTML = html;
    },

    /**
     * Load and render price chart
     */
    async loadChart(token, timeframe) {
        const canvas = document.getElementById('priceChart');
        const ctx = canvas.getContext('2d');

        // Destroy existing chart
        if (this.state.chart) {
            this.state.chart.destroy();
        }

        // Get chart data
        const chartData = await API.getOHLCVData(token.pairAddress, timeframe);

        if (chartData.length === 0) {
            ctx.fillStyle = '#666';
            ctx.font = '12px Arial';
            ctx.textAlign = 'center';
            ctx.fillText('No chart data available', canvas.width / 2, canvas.height / 2);
            return;
        }

        // Determine chart color based on price change
        const isPositive = chartData[chartData.length - 1].price >= chartData[0].price;
        const lineColor = isPositive ? '#00aa00' : '#cc0000';
        const bgColor = isPositive ? 'rgba(0, 170, 0, 0.1)' : 'rgba(204, 0, 0, 0.1)';

        // Format time labels based on timeframe
        const formatTimeLabel = (timestamp) => {
            const date = new Date(timestamp);
            switch (timeframe) {
                case '1M':
                case '5M':
                case '15M':
                    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
                case '1H':
                case '4H':
                    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                case '1D':
                    return date.toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit' });
                default:
                    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            }
        };

        // Create chart
        this.state.chart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: chartData.map(d => formatTimeLabel(d.time)),
                datasets: [{
                    data: chartData.map(d => d.price),
                    borderColor: lineColor,
                    backgroundColor: bgColor,
                    fill: true,
                    tension: 0.4,
                    pointRadius: 0,
                    borderWidth: 2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        display: false
                    },
                    tooltip: {
                        callbacks: {
                            label: (context) => API.formatPrice(context.raw)
                        }
                    }
                },
                scales: {
                    x: {
                        display: true,
                        grid: {
                            display: false
                        },
                        ticks: {
                            maxTicksLimit: 6,
                            font: {
                                size: 10
                            }
                        }
                    },
                    y: {
                        display: true,
                        grid: {
                            color: '#e0e0e0'
                        },
                        ticks: {
                            callback: (value) => API.formatPrice(value),
                            font: {
                                size: 10
                            }
                        }
                    }
                },
                interaction: {
                    intersect: false,
                    mode: 'index'
                }
            }
        });
    },

    /**
     * Switch chart timeframe
     */
    async switchChartTimeframe(timeframe) {
        // Update active tab
        document.querySelectorAll('.chart-tab').forEach(tab => {
            tab.classList.toggle('active', tab.getAttribute('data-timeframe') === timeframe);
        });

        // Reload chart
        if (this.state.selectedToken) {
            await this.loadChart(this.state.selectedToken, timeframe);
        }
    },

    /**
     * Close modal
     */
    closeModal() {
        document.getElementById('tokenModal').style.display = 'none';
        document.getElementById('modalOverlay').style.display = 'none';
        this.state.selectedToken = null;

        // Destroy chart
        if (this.state.chart) {
            this.state.chart.destroy();
            this.state.chart = null;
        }
    },

    /**
     * Copy to clipboard
     */
    async copyToClipboard(text, buttonEl = null) {
        try {
            await navigator.clipboard.writeText(text);

            if (buttonEl) {
                const originalText = buttonEl.textContent;
                buttonEl.textContent = '✓';
                buttonEl.classList.add('copy-success');

                setTimeout(() => {
                    buttonEl.textContent = originalText;
                    buttonEl.classList.remove('copy-success');
                }, 1000);
            }
        } catch (error) {
            console.error('Failed to copy:', error);

            // Fallback for older browsers
            const textarea = document.createElement('textarea');
            textarea.value = text;
            document.body.appendChild(textarea);
            textarea.select();
            document.execCommand('copy');
            document.body.removeChild(textarea);
        }
    },

    /**
     * Update status bar
     */
    updateStatus() {
        const tokens = this.state.tokens[this.state.currentTab] || [];
        document.getElementById('statusTotal').textContent = `Tokens: ${tokens.length}`;
        document.getElementById('statusLastUpdate').textContent = `Last update: ${new Date().toLocaleTimeString()}`;
    },

    /**
     * Update taskbar tray time
     */
    updateTrayTime() {
        const now = new Date();
        document.getElementById('trayTime').textContent = now.toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit'
        });
    },

    /**
     * Show error message
     */
    showError(message) {
        const errorDisplay = document.getElementById('errorDisplay');
        const errorMessage = document.getElementById('errorMessage');
        const tableContainer = document.getElementById('tableContainer');

        errorMessage.textContent = message;
        errorDisplay.style.display = 'block';
        tableContainer.style.display = 'none';

        // Update connection status
        document.getElementById('connectionStatus').textContent = '🔴';
    },

    /**
     * Hide error message
     */
    hideError() {
        document.getElementById('errorDisplay').style.display = 'none';
        document.getElementById('connectionStatus').textContent = '🟢';
    },

    /**
     * Escape HTML to prevent XSS
     */
    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    },

    // =====================
    // Launch Token Methods
    // =====================

    /**
     * Handle image upload and preview
     */
    handleImageUpload(event) {
        const file = event.target.files[0];
        const preview = document.getElementById('imagePreview');

        if (!file) {
            preview.innerHTML = '<span>No image selected</span>';
            this.state.launchImageData = null;
            this.validateLaunchForm();
            return;
        }

        // Check file size (5MB max)
        if (file.size > 5 * 1024 * 1024) {
            alert('Image must be less than 5MB');
            event.target.value = '';
            preview.innerHTML = '<span>No image selected</span>';
            this.state.launchImageData = null;
            this.validateLaunchForm();
            return;
        }

        // Read and preview image
        const reader = new FileReader();
        reader.onload = (e) => {
            this.state.launchImageData = e.target.result;
            preview.innerHTML = `<img src="${e.target.result}" alt="Token preview" style="max-width: 128px; max-height: 128px; border-radius: 8px;">`;
            this.validateLaunchForm();
        };
        reader.readAsDataURL(file);
    },

    /**
     * Update launch wallet UI
     */
    updateLaunchWalletUI() {
        const statusDiv = document.getElementById('launchWalletStatus');
        const connectedDiv = document.getElementById('launchWalletConnected');
        const addressSpan = document.getElementById('launchWalletAddress');

        if (this.state.walletAddress) {
            statusDiv.style.display = 'none';
            connectedDiv.style.display = 'flex';
            addressSpan.textContent = API.truncateAddress(this.state.walletAddress, 6, 6);
            addressSpan.title = this.state.walletAddress;

            // Set wallet as default fee recipient if empty
            const feeWallet1 = document.getElementById('feeWallet1');
            if (!feeWallet1.value) {
                feeWallet1.value = this.state.walletAddress;
            }
        } else {
            statusDiv.style.display = 'block';
            connectedDiv.style.display = 'none';
        }

        this.validateLaunchForm();
    },

    /**
     * Validate launch form and enable/disable button
     */
    validateLaunchForm() {
        const name = document.getElementById('tokenName').value.trim();
        const symbol = document.getElementById('tokenSymbol').value.trim();
        const description = document.getElementById('tokenDescription').value.trim();
        const hasImage = this.state.launchImageData !== null;
        const hasWallet = this.state.walletAddress !== null;

        const isValid = name && symbol && description && hasImage && hasWallet;

        document.getElementById('launchTokenBtn').disabled = !isValid || this.state.isLaunching;
    },

    /**
     * Update launch progress step
     */
    updateLaunchStep(stepNum, status) {
        const step = document.getElementById(`step${stepNum}`);
        if (!step) return;

        // Remove all status classes
        step.classList.remove('active', 'completed', 'error');

        // Add new status
        if (status === 'active') {
            step.classList.add('active');
        } else if (status === 'completed') {
            step.classList.add('completed');
            step.querySelector('.step-icon').textContent = '✓';
        } else if (status === 'error') {
            step.classList.add('error');
            step.querySelector('.step-icon').textContent = '✕';
        }
    },

    /**
     * Launch token
     */
    async launchToken() {
        if (this.state.isLaunching) return;

        // Validate wallet
        if (!this.state.walletAddress) {
            alert('Please connect your wallet first');
            return;
        }

        // Get form values
        const name = document.getElementById('tokenName').value.trim();
        const symbol = document.getElementById('tokenSymbol').value.trim().toUpperCase();
        const description = document.getElementById('tokenDescription').value.trim();
        const twitter = document.getElementById('tokenTwitter').value.trim();
        const telegram = document.getElementById('tokenTelegram').value.trim();
        const website = document.getElementById('tokenWebsite').value.trim();
        const image = this.state.launchImageData;

        // Validate
        if (!name || !symbol || !description || !image) {
            alert('Please fill in all required fields');
            return;
        }

        // Start launch process
        this.state.isLaunching = true;
        document.getElementById('launchTokenBtn').disabled = true;
        document.getElementById('launchProgress').style.display = 'block';
        document.getElementById('launchSuccess').style.display = 'none';

        try {
            // Step 1: Upload metadata and create token info
            this.updateLaunchStep(1, 'active');

            const tokenInfoResponse = await fetch('/api/bags/create-token-info', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name,
                    symbol,
                    description,
                    image,
                    twitter: twitter || undefined,
                    telegram: telegram || undefined,
                    website: website || undefined,
                    creator: this.state.walletAddress
                })
            });

            if (!tokenInfoResponse.ok) {
                const error = await tokenInfoResponse.json();
                throw new Error(error.error || 'Failed to create token info');
            }

            const tokenInfoResult = await tokenInfoResponse.json();
            console.log('Token info created:', tokenInfoResult);

            // Handle nested response structure from API
            const tokenData = tokenInfoResult.response || tokenInfoResult;
            if (!tokenData.tokenMint) {
                throw new Error('No token mint returned');
            }

            this.updateLaunchStep(1, 'completed');

            // Step 2: Create fee share config
            this.updateLaunchStep(2, 'active');

            const feeConfigResponse = await fetch('/api/bags/create-fee-config', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    tokenMint: tokenData.tokenMint,
                    wallet: this.state.walletAddress
                })
            });

            if (!feeConfigResponse.ok) {
                const error = await feeConfigResponse.json();
                throw new Error(error.error || error.response || 'Failed to create fee config');
            }

            const feeConfigResult = await feeConfigResponse.json();
            console.log('Fee config result:', feeConfigResult);

            // Get the configKey from response
            const feeConfig = feeConfigResult.response || feeConfigResult;
            let configKey = feeConfig.meteoraConfigKey;

            // If transactions need to be signed, sign them
            if (feeConfig.transactions && feeConfig.transactions.length > 0) {
                const phantom = window.solana;
                if (!phantom || !phantom.isPhantom) {
                    throw new Error('Phantom wallet not found');
                }

                for (const txData of feeConfig.transactions) {
                    const txBuffer = Uint8Array.from(atob(txData.transaction || txData), c => c.charCodeAt(0));
                    const tx = solanaWeb3.VersionedTransaction.deserialize(txBuffer);
                    await phantom.signAndSendTransaction(tx);
                }
            }

            if (!configKey) {
                throw new Error('No config key returned');
            }

            this.updateLaunchStep(2, 'completed');

            // Step 3: Create and sign launch transaction
            this.updateLaunchStep(3, 'active');

            const launchTxResponse = await fetch('/api/bags/create-launch-transaction', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ipfs: tokenData.tokenMetadata,
                    tokenMint: tokenData.tokenMint,
                    wallet: this.state.walletAddress,
                    initialBuyLamports: 0,
                    configKey: configKey
                })
            });

            if (!launchTxResponse.ok) {
                const error = await launchTxResponse.json();
                throw new Error(error.error || 'Failed to create launch transaction');
            }

            const launchTx = await launchTxResponse.json();
            console.log('Launch transaction created:', launchTx);

            // Handle response structure
            const launchData = launchTx.response || launchTx;
            if (!launchData.transaction) {
                throw new Error('No transaction returned');
            }

            // Decode and sign the launch transaction
            const phantom = window.solana;
            if (!phantom || !phantom.isPhantom) {
                throw new Error('Phantom wallet not found');
            }

            const transactionBuffer = Uint8Array.from(
                atob(launchData.transaction),
                c => c.charCodeAt(0)
            );

            const transaction = solanaWeb3.VersionedTransaction.deserialize(transactionBuffer);
            const { signature } = await phantom.signAndSendTransaction(transaction);

            console.log('Transaction signed:', signature);
            this.updateLaunchStep(3, 'completed');

            // Step 4: Confirm launch
            this.updateLaunchStep(4, 'active');

            // Wait a moment for confirmation
            await new Promise(resolve => setTimeout(resolve, 2000));

            this.updateLaunchStep(4, 'completed');

            // Show success
            document.getElementById('launchProgress').style.display = 'none';
            document.getElementById('launchSuccess').style.display = 'block';
            document.getElementById('launchedTokenAddress').textContent = tokenData.tokenMint;

            console.log('Token launched successfully!', tokenData.tokenMint);

        } catch (error) {
            console.error('Launch failed:', error);

            // Mark current step as error
            for (let i = 1; i <= 4; i++) {
                const step = document.getElementById(`step${i}`);
                if (step && step.classList.contains('active')) {
                    this.updateLaunchStep(i, 'error');
                    break;
                }
            }

            // Handle specific errors
            let errorMessage = error.message || 'Unknown error occurred';
            if (error.code === 4001 || errorMessage.includes('User rejected')) {
                errorMessage = 'Transaction cancelled by user';
            }

            alert(`Launch failed: ${errorMessage}`);

        } finally {
            this.state.isLaunching = false;
            this.validateLaunchForm();
        }
    },

    /**
     * Reset launch form for another token
     */
    resetLaunchForm() {
        // Reset form fields
        document.getElementById('tokenName').value = '';
        document.getElementById('tokenSymbol').value = '';
        document.getElementById('tokenDescription').value = '';
        document.getElementById('tokenTwitter').value = '';
        document.getElementById('tokenTelegram').value = '';
        document.getElementById('tokenWebsite').value = '';
        document.getElementById('tokenImage').value = '';
        document.getElementById('imagePreview').innerHTML = '<span>No image selected</span>';

        // Reset state
        this.state.launchImageData = null;
        this.state.isLaunching = false;

        // Hide success, show form
        document.getElementById('launchSuccess').style.display = 'none';
        document.getElementById('launchProgress').style.display = 'none';

        // Reset progress steps
        for (let i = 1; i <= 4; i++) {
            const step = document.getElementById(`step${i}`);
            if (step) {
                step.classList.remove('active', 'completed', 'error');
                step.querySelector('.step-icon').textContent = i;
            }
        }

        // Validate form
        this.validateLaunchForm();
    }
};

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    App.init();
});

// Export for console debugging
window.App = App;
