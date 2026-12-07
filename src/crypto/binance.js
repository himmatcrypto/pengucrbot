const axios = require('axios');

const BINANCE_BASE = 'https://api.binance.com/api/v3';

// Exclude stablecoins and fiat-pegged pairs so Top 100 reflects tradable crypto assets
const EXCLUDED_BASES = new Set([
  'USDC', 'FDUSD', 'TUSD', 'BUSD', 'USDP', 'DAI', 'EUR', 'GBP', 'AUD',
  'TRY', 'BRL', 'RUB', 'UAH', 'PLN', 'RON', 'ARS', 'BIDR', 'IDRT', 'NGN',
  'AEUR', 'EURI', 'USDE', 'USD1', 'RLUSD', 'BFUSD', 'XUSD'
]);

/**
 * Fetch Top N USDT pairs by 24h quote volume from Binance.
 * @param {number} limit
 * @returns {Promise<Array<{symbol: string, base: string, price: number, change24h: number, volume24h: number}>>}
 */
async function fetchTopCryptoPairs(limit = 100) {
  const { data } = await axios.get(`${BINANCE_BASE}/ticker/24hr`, { timeout: 30000 });

  const usdtPairs = data
    .filter((t) => {
      if (!t.symbol.endsWith('USDT')) return false;
      const base = t.symbol.slice(0, -4);
      if (EXCLUDED_BASES.has(base)) return false;
      // Exclude leveraged tokens like BTCUP, BTCDOWN, ETHBULL, ETHBEAR
      if (/(UP|DOWN|BULL|BEAR)$/.test(base)) return false;
      const vol = parseFloat(t.quoteVolume);
      const price = parseFloat(t.lastPrice);
      return Number.isFinite(vol) && vol > 0 && Number.isFinite(price) && price > 0;
    })
    .sort((a, b) => parseFloat(b.quoteVolume) - parseFloat(a.quoteVolume))
    .slice(0, limit)
    .map((t) => ({
      symbol: t.symbol,
      base: t.symbol.slice(0, -4),
      price: parseFloat(t.lastPrice),
      change24h: parseFloat(t.priceChangePercent),
      volume24h: parseFloat(t.quoteVolume),
    }));

  return usdtPairs;
}

/**
 * Fetch OHLCV klines from Binance.
 * @param {string} symbol e.g. 'BTCUSDT'
 * @param {'15m'|'1h'} interval
 * @param {number} limit
 * @returns {Promise<Array<{openTime: number, open: number, high: number, low: number, close: number, volume: number, closeTime: number}>>}
 */
async function fetchKlines(symbol, interval = '15m', limit = 250) {
  const { data } = await axios.get(`${BINANCE_BASE}/klines`, {
    params: { symbol, interval, limit },
    timeout: 30000,
  });

  return data.map((k) => ({
    openTime: k[0],
    open: parseFloat(k[1]),
    high: parseFloat(k[2]),
    low: parseFloat(k[3]),
    close: parseFloat(k[4]),
    volume: parseFloat(k[5]),
    closeTime: k[6],
  }));
}

module.exports = {
  fetchTopCryptoPairs,
  fetchKlines,
};
