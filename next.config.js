/** @type {import('next').NextConfig} */

// Endpoints do app Oriente no backend (vendedores, cashback), acessados pelo
// PDV via proxy do Next em /oriente-api/* (mesma origem, sem CORS).
const saleorApiUrl = process.env.NEXT_PUBLIC_SALEOR_API_URL || "http://localhost:8000/graphql/";
const orienteApiBase = saleorApiUrl.replace(/\/graphql\/?$/, "");

const config = {
	images: {
		remotePatterns: [
			{
				hostname: "*",
			},
		],
	},
	experimental: {
		typedRoutes: false,
	},
	async rewrites() {
		return [{ source: "/oriente-api/:path*", destination: `${orienteApiBase}/oriente/:path*/` }];
	},
};

export default config;
