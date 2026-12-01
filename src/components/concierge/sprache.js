// Echtes Sprachgespräch im Browser über die OpenAI Realtime API (WebRTC).
// Das Studio stellt ein kurzlebiges Sitzungstoken aus (120 s gültig); der
// eigentliche OpenAI-Schlüssel verlässt nie den Server.
import { beendeSprache, starteSprache } from './api.js'

export async function sprachGespraech({ onStatus, onTranskript, onEnde }) {
  const { token, modell, maxSekunden } = await starteSprache()

  const pc = new RTCPeerConnection()
  const audio = document.createElement('audio')
  audio.autoplay = true
  pc.ontrack = (e) => { audio.srcObject = e.streams[0] }

  let mikro
  try {
    mikro = await navigator.mediaDevices.getUserMedia({ audio: true })
  } catch {
    pc.close()
    throw new Error('Ohne Mikrofon-Freigabe geht das Sprachgespräch leider nicht. Du kannst mir aber gern schreiben.')
  }
  mikro.getTracks().forEach((t) => pc.addTrack(t, mikro))

  const transkript = []
  const kanal = pc.createDataChannel('oai-events')
  kanal.onmessage = (ev) => {
    let e
    try { e = JSON.parse(ev.data) } catch { return }
    if (e.type === 'conversation.item.input_audio_transcription.completed' && e.transcript?.trim()) {
      const z = { rolle: 'besucher', text: e.transcript.trim() }
      transkript.push(z)
      onTranskript?.(z)
    } else if (e.type === 'response.output_audio_transcript.done' && e.transcript?.trim()) {
      const z = { rolle: 'assistent', text: e.transcript.trim() }
      transkript.push(z)
      onTranskript?.(z)
    } else if (e.type === 'input_audio_buffer.speech_started') {
      onStatus?.('hoert')
    } else if (e.type === 'response.created') {
      onStatus?.('spricht')
    } else if (e.type === 'response.done') {
      onStatus?.('bereit')
    }
  }
  kanal.onopen = () => {
    onStatus?.('bereit')
    // Begrüßung anstoßen, damit der Assistent zuerst spricht.
    kanal.send(JSON.stringify({ type: 'response.create' }))
  }

  const offer = await pc.createOffer()
  await pc.setLocalDescription(offer)
  const res = await fetch(`https://api.openai.com/v1/realtime/calls?model=${encodeURIComponent(modell)}`, {
    method: 'POST',
    body: offer.sdp,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/sdp' },
  })
  if (!res.ok) {
    mikro.getTracks().forEach((t) => t.stop())
    pc.close()
    beendeSprache([], 0)
    throw new Error('Die Sprachverbindung konnte nicht aufgebaut werden. Schreib mir gern stattdessen.')
  }
  await pc.setRemoteDescription({ type: 'answer', sdp: await res.text() })

  const start = Date.now()
  let beendet = false
  const beenden = (grund) => {
    if (beendet) return
    beendet = true
    clearTimeout(timer)
    try { kanal.close() } catch { /* egal */ }
    mikro.getTracks().forEach((t) => t.stop())
    pc.close()
    audio.srcObject = null
    beendeSprache(transkript, Math.round((Date.now() - start) / 1000))
    onEnde?.(grund)
  }
  const timer = setTimeout(() => beenden('zeit'), (maxSekunden || 300) * 1000)
  pc.onconnectionstatechange = () => {
    if (['failed', 'disconnected', 'closed'].includes(pc.connectionState)) beenden('verbindung')
  }
  return { beenden: () => beenden('nutzer'), maxSekunden: maxSekunden || 300 }
}
