// ─────────────────────────────────────────────────────────────────────────────
// Picture-in-Picture da tela de combate: o canvas do Phaser vira um stream de
// vídeo (captureStream) e voa pra janela flutuante do sistema — dá pra ver a
// luta enquanto trabalha em outra janela. Suportado em navegadores Chromium;
// fora deles o botão não faz nada (o jogo segue normal).
// ─────────────────────────────────────────────────────────────────────────────

let video: HTMLVideoElement | null = null;
let stream: MediaStream | null = null;

/** O navegador suporta PiP de vídeo? */
export function pipSupported(): boolean {
  const canvas = document.querySelector('#game-container canvas');
  return !!canvas
    && typeof (canvas as HTMLCanvasElement).captureStream === 'function'
    && 'requestPictureInPicture' in HTMLVideoElement.prototype;
}

/** Cria (uma vez) o vídeo escondido ligado ao stream do canvas. */
function ensureVideo(): HTMLVideoElement | null {
  if (video) return video;
  const canvas = document.querySelector('#game-container canvas') as HTMLCanvasElement | null;
  if (!canvas) return null;
  video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  // escondido mas presente no DOM (requestPictureInPicture exige)
  video.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:0;pointer-events:none;z-index:-1';
  document.body.appendChild(video);
  stream = canvas.captureStream(30);
  video.srcObject = stream;
  // janelinha fechada: libera a captura (na próxima entrada o stream refaz)
  video.addEventListener('leavepictureinpicture', () => {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    video?.remove();
    video = null;
  });
  return video;
}

/** Alterna: entra no PiP (ou sai, se já estiver dentro). */
export async function togglePip(): Promise<void> {
  if (document.pictureInPictureElement) {
    await document.exitPictureInPicture();
    return;
  }
  const v = ensureVideo();
  if (!v) return;
  try {
    await v.play();
    await v.requestPictureInPicture();
  } catch {
    // sem suporte/negado: o jogo continua normalmente
  }
}