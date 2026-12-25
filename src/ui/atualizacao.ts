import { useEffect, useRef, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { sessaoAberta } from '../dados/treino.ts'

export interface Atualizacao { nova: boolean; aplicar: () => void; procurar: () => Promise<'nova' | 'em-dia' | 'sem-rede'> }

/**
 * No iPhone, reabrir pelo ícone só acorda a página: sem navegação, o sistema não procura versão nova.
 * Por isso o app pergunta sozinho ao abrir, ao voltar para a frente e ao recuperar a rede.
 */
export function useAtualizacao(parado: boolean): Atualizacao {
  const reg = useRef<ServiceWorkerRegistration | undefined>(undefined), livre = useRef(parado), aplicando = useRef(false), saiu = useRef(true)
  const [achou, setAchou] = useState(false)
  livre.current = parado
  const { needRefresh: [avisada], updateServiceWorker } = useRegisterSW({ onRegisteredSW: (_, r) => { reg.current = r; if (r?.waiting) setAchou(true) } })
  const nova = avisada || achou

  const aplicar = () => {
    if (aplicando.current) return
    aplicando.current = true
    // Pede para a versão nova assumir; se o iPhone não avisar que ela assumiu, recarrega assim mesmo.
    reg.current?.waiting?.postMessage({ type: 'SKIP_WAITING' })
    void updateServiceWorker(true)
    setTimeout(() => location.reload(), 2500)
  }
  const procurar: Atualizacao['procurar'] = async () => {
    const r = reg.current ?? (await navigator.serviceWorker?.getRegistration())
    if (!r) return 'sem-rede'
    try { await r.update() } catch { return 'sem-rede' }
    const n = r.installing
    if (n) await new Promise<void>(ok => { const v = () => { if (n.state !== 'installing') ok() }; n.addEventListener('statechange', v); v(); setTimeout(ok, 20_000) })
    if (r.waiting) setAchou(true)
    return r.waiting ? 'nova' : 'em-dia'
  }

  useEffect(() => {
    let ultima = 0
    const ver = () => {
      if (document.visibilityState === 'hidden') { saiu.current = true; return }
      if (Date.now() - ultima < 30_000) return
      ultima = Date.now()
      void procurar()
    }
    const i = setInterval(ver, 30 * 60_000)
    document.addEventListener('visibilitychange', ver); addEventListener('online', ver); addEventListener('pageshow', ver)
    const t = setTimeout(ver, 1500)
    return () => { clearInterval(i); clearTimeout(t); document.removeEventListener('visibilitychange', ver); removeEventListener('online', ver); removeEventListener('pageshow', ver) }
  }, []) // eslint-disable-line

  // Acabou de abrir ou voltar, na tela inicial e sem treino aberto: atualiza sozinho. No meio do uso, só avisa.
  useEffect(() => {
    if (!nova || !saiu.current) return
    void sessaoAberta().then(s => { if (!s && livre.current && !document.activeElement?.closest('input,textarea')) aplicar() })
  }, [nova])
  useEffect(() => {
    const usou = () => { saiu.current = false }
    addEventListener('pointerdown', usou, true)
    return () => removeEventListener('pointerdown', usou, true)
  }, [])
  return { nova, aplicar, procurar }
}
