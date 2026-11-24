const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export const formatMoney = (amount: number) => money.format(amount);

/** "12,50" / "12.50" / "R$ 12,50" -> 12.5 (NaN se inválido). */
export function parseMoney(value: string): number {
	const cleaned = value.replace(/[^\d,.-]/g, "");
	if (!cleaned) return 0;
	// Aceita "1.234,56" (pt-BR) e "1234.56".
	const normalized = cleaned.includes(",") ? cleaned.replace(/\./g, "").replace(",", ".") : cleaned;
	return Number(normalized);
}

export const round2 = (value: number) => Math.round(value * 100) / 100;

export const onlyDigits = (value: string) => value.replace(/\D/g, "");

export function isValidCpf(value: string): boolean {
	const digits = onlyDigits(value);
	if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;
	for (const size of [9, 10]) {
		let total = 0;
		for (let i = 0; i < size; i++) total += Number(digits[i]) * (size + 1 - i);
		if (((total * 10) % 11) % 10 !== Number(digits[size])) return false;
	}
	return true;
}

export function formatCpf(value: string): string {
	const d = onlyDigits(value).slice(0, 11);
	return d
		.replace(/^(\d{3})(\d)/, "$1.$2")
		.replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
		.replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
}
