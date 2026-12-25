# AssetBench Control Room

Private, phone-first Cloudflare analytics for **assetbench.co.uk** and **habitat.assetbench.co.uk**. It's for the owner only, and installs as an iPhone home-screen app.

- **Overview**: visitors, page views, requests, bandwidth, daily average and changes vs the previous period, for 24H / 7D / 30D / 90D
- **Traffic**: activity over time, spikes, countries, mobile vs desktop, referrers, search engines
- **Pages & tools**: top pages, most popular tools, pages gaining or losing traffic
- **Visitors**: geography, devices, OS, browsers, direct / search / referral / AI-assistant traffic
- **Performance**: cache hit ratio, bandwidth, HTTP status codes and error rates, 404 and 5xx paths, response times, Workers, security events
- **Bots**: Cloudflare-verified bots vs user-agent estimates, Googlebot and Bingbot activity, unusual spikes
- **Insights**: growth, tools worth promoting, landing-page opportunities, unusual changes (no invented revenue)

It's one Cloudflare Worker with Workers Static Assets, a Vite and vanilla-JS front end, uPlot charts, and KV for sessions and caching. The app is about 36 KB gzipped.

```bash
npm install
npm test
npm run deploy   # after following SETUP.md
```

- **SETUP.md** covers the API token, configuration, deployment, the iPhone install and how security works.
- **HABITAT-ACCESS.md** covers locking down habitat.assetbench.co.uk with Cloudflare Access.
