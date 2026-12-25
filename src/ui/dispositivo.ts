import { useEffect, useState } from 'react'

type NavIOS = Navigator & { standalone?: boolean }
export const instalado = () => matchMedia('(display-mode: standalone)').matches || (navigator as NavIOS).standalone === true
export const ehIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

// ---------- Som ----------
let audio: AudioContext | null = null
/** O iOS só libera áudio a partir de um toque; chamado em todo toque na tela. */
export function prepararSom() {
  try { audio ??= new AudioContext(); if (audio.state !== 'running') void audio.resume() } catch { /* sem áudio: resta o aviso visual */ }
}
export async function tocarAviso() {
  try {
    if (!audio) return
    if (audio.state !== 'running') await audio.resume()
    const t0 = audio.currentTime + 0.05
    for (const [i, f] of [880, 880, 1175].entries()) {
      const o = audio.createOscillator(), g = audio.createGain(), t = t0 + i * 0.22
      o.frequency.value = f; o.type = 'square'
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18)
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.2)
    }
  } catch { /* idem */ }
}

// ---------- Tela ligada ----------
export function useTelaLigada(ligar: boolean) {
  useEffect(() => {
    if (!ligar || !('wakeLock' in navigator)) return
    let trava: WakeLockSentinel | null = null, vivo = true
    const pedir = async () => {
      if (document.visibilityState !== 'visible' || (trava && !trava.released)) return
      try {
        const t = await navigator.wakeLock.request('screen')
        if (vivo) trava = t; else void t.release()
      } catch { /* bateria fraca ou recusa do sistema */ }
    }
    void pedir()
    document.addEventListener('visibilitychange', pedir)
    return () => { vivo = false; document.removeEventListener('visibilitychange', pedir); void trava?.release() }
  }, [ligar])
}

/** Força nova leitura do relógio enquanto `ativo`, e na hora ao voltar para o app. */
export function useAgora(ativo: boolean, ms = 250): number {
  const [agora, set] = useState(Date.now)
  useEffect(() => {
    if (!ativo) return
    const f = () => set(Date.now())
    f()
    const i = setInterval(f, ms)
    document.addEventListener('visibilitychange', f)
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', f) }
  }, [ativo, ms])
  return agora
}
