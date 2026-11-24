/* eslint-disable @next/next/no-img-element */

/**
 * Marca Oriente. O PDV tem fundo preto, então usa a versão branca
 * (arquivos em public/brand; originais em /brand na raiz do projeto).
 */
export function BrandHorizontal({ className = "h-6 w-auto" }: { className?: string }) {
	return <img src="/brand/oriente-horizontal-white.png" alt="Oriente" className={className} />;
}

export function BrandLogo({ className = "h-40 w-auto" }: { className?: string }) {
	return <img src="/brand/oriente-logo-white.png" alt="Oriente 东方" className={className} />;
}
