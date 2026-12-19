"use client";

import { CreditCard, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatMoney } from "./format";
import { inputClass, Modal } from "./Modal";
import { parseTefMenu, tefAmount, tefBridge, tefFunction, tefProof, type TefDoc, type TefEvent } from "./tef";

type Proof = ReturnType<typeof tefProof>;

/**
 * Transação no pinpad: mostra as mensagens da CliSiTef e responde às perguntas
 * (menus, confirmações e campos). Fecha com onDone (aprovada) ou onFail.
 */
export function TefDialog({
	tipo,
	amount,
	installments,
	doc,
	onDone,
	onFail,
}: {
	tipo: "credito" | "debito";
	amount: number;
	/** Parcelas combinadas no caixa (só para lembrar o operador na escolha do TEF). */
	installments: number;
	doc: TefDoc;
	onDone: (proof: Proof) => void;
	onFail: (message: string) => void;
}) {
	const [operatorMsg, setOperatorMsg] = useState("Iniciando o TEF…");
	const [clientMsg, setClientMsg] = useState("");
	const [title, setTitle] = useState("");
	const [question, setQuestion] = useState<TefEvent | null>(null);
	const [answer, setAnswer] = useState("");
	const [cancelling, setCancelling] = useState(false);
	const started = useRef(false);

	useEffect(() => {
		const tef = tefBridge();
		if (!tef || started.current) return;
		started.current = true;
		const off = tef.onEvent((ev) => {
			if (ev.ev === "pergunta") {
				setAnswer("");
				setQuestion(ev);
				return;
			}
			const t = ev.texto.trim();
			switch (ev.comando) {
				case 1:
					setOperatorMsg(t);
					break;
				case 2:
					setClientMsg(t);
					break;
				case 3:
					setOperatorMsg(t);
					setClientMsg(t);
					break;
				case 4:
				case 15:
					setTitle(t);
					break;
				case 11:
					setOperatorMsg("");
					break;
				case 12:
					setClientMsg("");
					break;
				case 13:
					setOperatorMsg("");
					setClientMsg("");
					break;
				case 14:
				case 16:
					setTitle("");
					break;
			}
		});
		void tef
			.pay({ funcao: tefFunction(tipo), valor: tefAmount(amount), doc, operador: "" })
			.then((res) => {
				off();
				if (res.ok) onDone(tefProof(res.campos));
				else onFail(res.error);
			})
			.catch((e: Error) => {
				off();
				onFail(e.message);
			});
		// Uma transação por abertura da janela.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	const respond = (valor: string, continua = 0) => {
		setQuestion(null);
		tefBridge()?.respond(valor, continua);
	};

	const cancel = () => {
		setCancelling(true);
		if (question) respond("", -1);
		else tefBridge()?.cancel();
	};

	const q = question;
	const menu = q && (q.comando === 21 || q.comando === 42) ? parseTefMenu(q.texto) : null;
	const isField = q && !menu && q.comando !== 20 && q.comando !== 22;
	const fieldOk =
		!isField || (answer.length >= Math.max(q?.min ?? 0, 0) && (!q?.max || answer.length <= q.max));

	return (
		<Modal
			title={`TEF · ${tipo === "debito" ? "Débito" : "Crédito"} ${formatMoney(amount)}`}
			onClose={cancel}
		>
			<div className="space-y-4">
				{tipo === "credito" && installments > 1 && (
					<p className="rounded-xl bg-neutral-950 p-3 text-sm text-neutral-300">
						Parcelas combinadas: <b>{installments}x</b>. Escolha o mesmo no TEF.
					</p>
				)}
				{title && <p className="text-sm font-semibold uppercase tracking-wide text-neutral-400">{title}</p>}

				{!q && (
					<div className="flex items-center gap-3 rounded-xl border border-neutral-700 bg-neutral-950 p-4">
						{operatorMsg ? (
							<Loader2 className="h-6 w-6 shrink-0 animate-spin text-neutral-400" />
						) : (
							<CreditCard className="h-6 w-6 shrink-0 text-neutral-400" />
						)}
						<p className="whitespace-pre-line text-lg">{operatorMsg || "Aguardando o pinpad…"}</p>
					</div>
				)}
				{clientMsg && clientMsg !== operatorMsg && (
					<p className="whitespace-pre-line text-sm text-neutral-400">Pinpad: {clientMsg}</p>
				)}

				{q && (
					<div className="space-y-3 rounded-xl border border-white/30 bg-neutral-950 p-4">
						{q.texto && !menu && <p className="whitespace-pre-line text-lg">{q.texto}</p>}

						{q.comando === 20 && (
							<div className="grid grid-cols-2 gap-3">
								<button
									autoFocus
									onClick={() => respond("0")}
									className="rounded-xl bg-white px-4 py-3 font-bold text-black hover:bg-neutral-200"
								>
									Sim
								</button>
								<button
									onClick={() => respond("1")}
									className="rounded-xl border border-neutral-600 px-4 py-3 font-semibold hover:bg-neutral-800"
								>
									Não
								</button>
							</div>
						)}

						{q.comando === 22 && (
							<button
								autoFocus
								onClick={() => respond("")}
								className="w-full rounded-xl bg-white px-4 py-3 font-bold text-black hover:bg-neutral-200"
							>
								OK
							</button>
						)}

						{menu && (
							<div className="grid gap-2">
								{menu.map((opt, i) => (
									<button
										key={opt.value}
										autoFocus={i === 0}
										onClick={() => respond(opt.value)}
										className="rounded-xl border border-neutral-700 px-4 py-3 text-left font-medium hover:border-white hover:bg-neutral-800"
									>
										{opt.label}
									</button>
								))}
							</div>
						)}

						{isField && (
							<form
								onSubmit={(e) => {
									e.preventDefault();
									if (fieldOk) respond(answer);
								}}
								className="space-y-3"
							>
								<input
									autoFocus
									type={q.comando === 41 ? "password" : "text"}
									inputMode={q.comando === 34 ? "decimal" : undefined}
									value={answer}
									maxLength={q.max || undefined}
									onChange={(e) => setAnswer(e.target.value)}
									className={`${inputClass} text-lg`}
								/>
								<button
									type="submit"
									disabled={!fieldOk}
									className="w-full rounded-xl bg-white px-4 py-3 font-bold text-black hover:bg-neutral-200 disabled:opacity-50"
								>
									Continuar
								</button>
							</form>
						)}

						{q.comando !== 22 && (
							<button
								onClick={() => respond("", 1)}
								className="text-sm text-neutral-400 underline-offset-2 hover:text-white hover:underline"
							>
								Voltar
							</button>
						)}
					</div>
				)}

				<button
					onClick={cancel}
					disabled={cancelling}
					className="w-full rounded-xl border border-red-900 px-4 py-3 font-semibold text-red-300 hover:bg-red-950 disabled:opacity-50"
				>
					{cancelling ? "Cancelando…" : "Cancelar transação"}
				</button>
			</div>
		</Modal>
	);
}
