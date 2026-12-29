// The light build uses the same audio playback API and omits alternate video features.
declare module 'hls.js/light' {
  export { default } from 'hls.js';
}
