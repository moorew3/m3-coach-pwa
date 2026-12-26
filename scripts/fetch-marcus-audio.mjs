import { restorePinnedMarcus } from "./restore-pinned-marcus.mjs";

const assets = [
  {
    url: "https://resource2.heygen.ai/text_to_speech/f9cf147f9f16428d960df47c12971b9f/0fadce1e82af494a93873aa38ea8d106/id=dbee98ea-0805-47f5-adc3-18333a8b8f71.wav",
    path: "public/media/marcus/intro.wav",
    minBytes: 1000,
  },
  {
    url: "https://resource2.heygen.ai/text_to_speech/f9cf147f9f16428d960df47c12971b9f/0fadce1e82af494a93873aa38ea8d106/id=6f4f3443-074c-492f-a81d-2f46557413e6.wav",
    path: "public/media/marcus/cues.wav",
    minBytes: 1000,
  },
];

for (const asset of assets) {
  const result=await restorePinnedMarcus(asset.path.replace(/^public\/media\//, ""),asset.url);
  console.log(`Preserved ${asset.path} (${result.bytes.length} bytes; ${result.source})`);
}
