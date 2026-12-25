import { createContext, useContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { lerNumero, num } from '../dominio/formato.ts'

// ---------- Ícones ----------
const D = {
  mais: 'M12 5v14M5 12h14', menos: 'M5 12h14', ok: 'M5 12.5l4.5 4.5L19 7.5', voltar: 'M15 5l-7 7 7 7', fechar: 'M6 6l12 12M18 6L6 18',
  menu: 'M5 12h.01M12 12h.01M19 12h.01', subir: 'M12 19V5M6 11l6-6 6 6', descer: 'M12 5v14M6 13l6 6 6-6', seta: 'M9 5l7 7-7 7',
  treino: 'M4 9v6M7.5 6.5v11M16.5 6.5v11M20 9v6M7.5 12h9', historico: 'M5 6h14v14H5zM5 10h14M9 3.5V7M15 3.5V7', evolucao: 'M4 19h16M5 15l4.5-5 4 3L19 6',
  ajustes: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5', lapis: 'M5 19l1-4L16 5l3 3L9 18z',
} as const
export type NomeIcone = keyof typeof D
export const Icone = ({ n, t = 24 }: { n: NomeIcone; t?: number }) => (
  <svg width={t} height={t} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={n === 'menu' ? 3.5 : 2.25} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0"><path d={D[n]} /></svg>
)

// ---------- Botões ----------
const ESTILO = {
  marca: 'bg-marca text-sobre font-bold active:brightness-90', alto: 'bg-alto text-texto font-semibold active:brightness-125',
  linha: 'border-[1.5px] border-linha text-texto font-semibold active:bg-alto', nu: 'text-texto active:bg-alto', perigo: 'border border-linha text-perigo font-semibold active:bg-alto',
}
export function Botao({ estilo = 'alto', className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { estilo?: keyof typeof ESTILO }) {
  return <button type="button" {...p} className={`flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 disabled:opacity-40 ${ESTILO[estilo]} ${className}`} />
}
export const BotaoIcone = ({ icone, rotulo, className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { icone: NomeIcone; rotulo: string }) => (
  <button type="button" aria-label={rotulo} {...p} className={`flex size-12 shrink-0 items-center justify-center rounded-xl active:bg-alto disabled:opacity-30 ${className}`}><Icone n={icone} /></button>
)

// ---------- Números ----------
/** Grava ao sair do campo; o App tira o foco em qualquer toque fora e quando o app vai para segundo plano. */
export function CampoNumero({ valor, aoMudar, rotulo, inteiro, className = '', vazio = '–' }: { valor: number | null; aoMudar: (n: number | null) => void; rotulo: string; inteiro?: boolean; className?: string; vazio?: string }) {
  const [texto, setTexto] = useState<string | null>(null)
  const mostrado = valor === null ? '' : num(valor).replace(/\./g, '')
  return (
    <input
      aria-label={rotulo} type="text" inputMode={inteiro ? 'numeric' : 'decimal'} autoComplete="off" enterKeyHint="done" placeholder={vazio}
      value={texto ?? mostrado} className={`n w-full min-w-0 bg-transparent text-center placeholder:text-suave ${className}`}
      onFocus={e => { setTexto(mostrado); const alvo = e.currentTarget; requestAnimationFrame(() => { if (document.activeElement === alvo) alvo.select() }) }}
      onChange={e => setTexto(e.target.value)}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
      onBlur={() => {
        if (texto === null) return
        const lido = lerNumero(texto), n = lido !== null && inteiro ? Math.round(lido) : lido
        // Texto ilegível mantém o valor anterior; só apagar tudo esvazia.
        if (n !== valor && (n !== null || texto.trim() === '')) aoMudar(n)
        setTexto(null)
      }}
    />
  )
}

export function Passo({ rotulo, texto, menos, mais }: { rotulo: string; texto: ReactNode; menos?: () => void; mais?: () => void }) {
  return (
    <div className="flex items-center rounded-xl bg-alto" role="group" aria-label={rotulo}>
      <BotaoIcone icone="menos" rotulo={`Diminuir ${rotulo}`} onClick={menos} disabled={!menos} />
      <span className="n min-w-12 text-center font-semibold">{texto}</span>
      <BotaoIcone icone="mais" rotulo={`Aumentar ${rotulo}`} onClick={mais} disabled={!mais} />
    </div>
  )
}

// ---------- Estrutura ----------
export function Tela({ titulo, voltar, acao, rodape, children }: { titulo: ReactNode; voltar?: () => void; acao?: ReactNode; rodape?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-full flex-col">
      <header className={`topo lados flex shrink-0 items-center gap-1 ${voltar ? 'min-h-14 pb-1' : 'min-h-18 pt-4 pb-2'}`}>
        {voltar && <BotaoIcone icone="voltar" rotulo="Voltar" onClick={voltar} className="-ml-3" />}
        <h1 className={`placa min-w-0 flex-1 truncate ${voltar ? 'text-xl' : 'text-[28px]'}`}>{titulo}</h1>
        {acao}
      </header>
      <main className="lados min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4">{children}</main>
      {rodape && <footer className="campo base lados shrink-0 pt-3">{rodape}</footer>}
    </div>
  )
}

export function Folha({ titulo, fechar, children, rodape }: { titulo: string; fechar: () => void; children: ReactNode; rodape?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.focus()
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') fechar() }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, []) // eslint-disable-line
  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-end bg-black/60" onClick={fechar}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal aria-label={titulo} onClick={e => e.stopPropagation()} className="sobe base lados flex max-h-[88%] flex-col rounded-t-3xl bg-painel pt-3 outline-none">
        <div className="flex items-center"><h2 className="min-w-0 flex-1 placa truncate text-xl">{titulo}</h2><BotaoIcone icone="fechar" rotulo="Fechar" onClick={fechar} className="-mr-3" /></div>
        <div className="min-h-0 overflow-y-auto overscroll-contain pb-2">{children}</div>
        {rodape && <div className="shrink-0 pt-3">{rodape}</div>}
      </div>
    </div>
  )
}

export const Campo = ({ rotulo, children }: { rotulo: string; children: ReactNode }) => (
  <label className="block"><span className="mb-1 block text-sm text-suave">{rotulo}</span>{children}</label>
)
export const CAIXA = 'w-full min-h-12 rounded-xl border border-linha bg-fundo px-3 text-texto'

/** Texto livre: grava ao sair do campo. */
export function CampoTexto({ valor, aoMudar, rotulo, linhas, dica }: { valor: string; aoMudar: (t: string) => void; rotulo: string; linhas?: number; dica?: string }) {
  const [t, setT] = useState(valor)
  useEffect(() => setT(valor), [valor])
  const p = { value: t, placeholder: dica, className: `${CAIXA} ${linhas ? 'py-2' : ''}`, onBlur: () => { if (t !== valor) aoMudar(t.trim()) } }
  return <Campo rotulo={rotulo}>{linhas ? <textarea rows={linhas} {...p} onChange={e => setT(e.target.value)} /> : <input {...p} onChange={e => setT(e.target.value)} />}</Campo>
}

export function Opcoes<T extends string>({ rotulo, valor, opcoes, aoMudar }: { rotulo: string; valor: T; opcoes: readonly (readonly [T, string])[]; aoMudar: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={rotulo}>
      <span className="mb-1 block text-sm text-suave">{rotulo}</span>
      <div className="grid grid-cols-2 gap-2">
        {opcoes.map(([v, t]) => <button key={v} type="button" role="radio" aria-checked={v === valor} onClick={() => aoMudar(v)} className={`min-h-12 rounded-xl border px-2 font-semibold ${v === valor ? 'border-tinta text-tinta' : 'border-linha'}`}>{t}</button>)}
      </div>
    </div>
  )
}

export function Chave({ rotulo, detalhe, ligada, aoMudar }: { rotulo: string; detalhe?: string; ligada: boolean; aoMudar: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={ligada} onClick={() => aoMudar(!ligada)} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
      <span className="flex-1"><span className="font-semibold">{rotulo}</span>{detalhe && <span className="block text-sm text-suave">{detalhe}</span>}</span>
      <span className={`flex h-8 w-14 shrink-0 items-center rounded-full p-1 ${ligada ? 'justify-end bg-marca' : 'bg-linha'}`}><span className={`size-6 rounded-full ${ligada ? 'bg-sobre' : 'bg-texto'}`} /></span>
    </button>
  )
}

// ---------- Aviso com desfazer ----------
type Avisar = (texto: string, desfazer?: () => Promise<void>) => void
const Ctx = createContext<Avisar>(() => {})
export const useAviso = () => useContext(Ctx)
export function ProvedorAviso({ children }: { children: ReactNode }) {
  const [a, setA] = useState<{ texto: string; desfazer?: () => Promise<void>; k: number } | null>(null)
  useEffect(() => { if (!a) return; const t = setTimeout(() => setA(null), a.desfazer ? 8000 : 3500); return () => clearTimeout(t) }, [a])
  return (
    <Ctx.Provider value={(texto, desfazer) => setA({ texto, desfazer, k: Date.now() })}>
      {children}
      {a && (
        // No alto da tela, para nunca cobrir o botão de concluir.
        <div role="status" className="topo lados pointer-events-none fixed inset-x-0 top-0 z-40">
          <div className="pointer-events-auto flex min-h-14 items-center gap-2 sobe rounded-xl bg-texto pl-4 pr-1 text-fundo shadow-lg">
            <span className="flex-1 py-2">{a.texto}</span>
            {a.desfazer && <button type="button" className="min-h-12 px-3 font-bold underline" onClick={() => { void a.desfazer!(); setA(null) }}>Desfazer</button>}
          </div>
        </div>
      )}
    </Ctx.Provider>
  )
}
