import { Inter } from "next/font/google";
import "./globals.css";
import { type ReactNode } from "react";
import { type Metadata, type Viewport } from "next";
import { AuthProvider } from "@/ui/components/AuthProvider";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
	title: "Oriente PDV",
	description: "Frente de caixa das lojas físicas Oriente.",
	robots: { index: false, follow: false },
};

export const viewport: Viewport = {
	themeColor: "#000000",
	colorScheme: "dark",
};

export default function RootLayout(props: { children: ReactNode }) {
	return (
		<html lang="pt-BR" className="h-full bg-black">
			<body className={`${inter.className} h-full bg-black text-neutral-100 antialiased`}>
				<AuthProvider>{props.children}</AuthProvider>
			</body>
		</html>
	);
}
