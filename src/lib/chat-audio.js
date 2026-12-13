// Pure PCM encoder shared by the chat recorder and its regression tests.
export function encodeAudioBufferToWav(decoded, targetRate = 16000) {
  if (!decoded || !Number.isInteger(decoded.sampleRate) || decoded.sampleRate <= 0
      || !Number.isInteger(decoded.length) || decoded.length <= 0
      || !Number.isInteger(decoded.numberOfChannels) || decoded.numberOfChannels <= 0
      || typeof decoded.getChannelData !== "function"
      || !Number.isInteger(targetRate) || targetRate <= 0) {
    throw new TypeError("Invalid decoded audio buffer.");
  }

  const frames = Math.ceil(decoded.length / decoded.sampleRate * targetRate);
  if (!Number.isSafeInteger(frames) || frames <= 0 || frames > Math.floor((0xffffffff - 36) / 2)) {
    throw new RangeError("Audio recording is too large to encode.");
  }
  const channels = Array.from({ length: decoded.numberOfChannels }, (_, channel) => {
    const values = decoded.getChannelData(channel);
    if (!values || values.length < decoded.length) throw new TypeError("Audio channel data is incomplete.");
    return values;
  });
  const buffer = new ArrayBuffer(44 + frames * 2);
  const view = new DataView(buffer);
  const write = (offset, value) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  };
  write(0, "RIFF"); view.setUint32(4, 36 + frames * 2, true);
  write(8, "WAVE"); write(12, "fmt "); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  write(36, "data"); view.setUint32(40, frames * 2, true);

  for (let frame = 0; frame < frames; frame++) {
    const sourcePosition = frame * decoded.sampleRate / targetRate;
    const sourceIndex = Math.min(Math.floor(sourcePosition), decoded.length - 1);
    const nextIndex = Math.min(sourceIndex + 1, decoded.length - 1);
    const fraction = sourcePosition - sourceIndex;
    let sample = 0;
    for (const channel of channels) {
      sample += (channel[sourceIndex] + (channel[nextIndex] - channel[sourceIndex]) * fraction) / channels.length;
    }
    sample = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + frame * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}
