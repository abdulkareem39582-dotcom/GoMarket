import test from "node:test";
import assert from "node:assert/strict";
import { encodeAudioBufferToWav } from "../src/lib/chat-audio.js";

function decodedAudio({ sampleRate = 16000, channels = [[0, 0.5, -0.5, 1]] } = {}) {
  const length = channels[0]?.length || 0;
  return {
    sampleRate,
    length,
    numberOfChannels: channels.length,
    getChannelData(index) { return Float32Array.from(channels[index]); }
  };
}

async function wavBytes(audio, targetRate) {
  return new DataView(await encodeAudioBufferToWav(audio, targetRate).arrayBuffer());
}

test("encodes a valid mono PCM WAV header at the requested sample rate", async () => {
  const wav = await wavBytes(decodedAudio(), 16000);
  assert.equal(String.fromCharCode(...Array.from({ length: 4 }, (_, i) => wav.getUint8(i))), "RIFF");
  assert.equal(String.fromCharCode(...Array.from({ length: 4 }, (_, i) => wav.getUint8(8 + i))), "WAVE");
  assert.equal(wav.getUint16(20, true), 1);
  assert.equal(wav.getUint16(22, true), 1);
  assert.equal(wav.getUint32(24, true), 16000);
  assert.equal(wav.getUint32(28, true), 32000);
  assert.equal(wav.getUint16(32, true), 2);
  assert.equal(wav.getUint16(34, true), 16);
  assert.equal(wav.getUint32(40, true), 8);
  assert.equal(wav.byteLength, 52);
});

test("resamples audio to the requested output frame count", async () => {
  const wav = await wavBytes(decodedAudio({ sampleRate: 8000 }), 16000);
  assert.equal(wav.getUint32(24, true), 16000);
  assert.equal(wav.getUint32(40, true), 16);
  assert.equal(wav.byteLength, 60);
});

test("mixes stereo channels into mono PCM samples", async () => {
  const wav = await wavBytes(decodedAudio({ channels: [[1, 1], [-1, -1]] }), 16000);
  assert.equal(wav.getInt16(44, true), 0);
  assert.equal(wav.getInt16(46, true), 0);
});

test("clamps samples and encodes signed 16-bit PCM safely", async () => {
  const wav = await wavBytes(decodedAudio({ channels: [[-2, 2, -1, 1]] }), 16000);
  assert.equal(wav.getInt16(44, true), -32768);
  assert.equal(wav.getInt16(46, true), 32767);
  assert.equal(wav.getInt16(48, true), -32768);
  assert.equal(wav.getInt16(50, true), 32767);
});

test("rejects invalid audio buffers and incomplete channel data", () => {
  assert.throws(() => encodeAudioBufferToWav(null), TypeError);
  assert.throws(() => encodeAudioBufferToWav(decodedAudio({ sampleRate: 0 })), TypeError);
  assert.throws(() => encodeAudioBufferToWav(decodedAudio(), 0), TypeError);
  const incomplete = { ...decodedAudio(), getChannelData: () => new Float32Array(1) };
  assert.throws(() => encodeAudioBufferToWav(incomplete), TypeError);
});

test("a maximum-length 120-second recording stays below the 10 MB storage limit", async () => {
  const sampleCount = 16000 * 120;
  const samples = new Float32Array(sampleCount);
  const audio = {
    sampleRate: 16000,
    length: sampleCount,
    numberOfChannels: 1,
    getChannelData() { return samples; }
  };
  const wav = encodeAudioBufferToWav(audio);
  assert.equal(wav.size, 44 + sampleCount * 2);
  assert.ok(wav.size < 10 * 1024 * 1024);
});
