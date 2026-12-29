# Bundled local OCR

- Tesseract.js 6.0.1, npm tarball https://registry.npmjs.org/tesseract.js/-/tesseract.js-6.0.1.tgz. Package SHA-512 verified against npm metadata: /sPvMvrCtgxnNRCjbTYbr7BRu0yfWDsMZQ2a/T5aN/L1t8wUQN6tTWv6p6FwzpoEBA0jrN2UD2SX4QQFRdoDbA==. License: js-LICENSE.
- Tesseract.js-core 6.0.0, npm tarball https://registry.npmjs.org/tesseract.js-core/-/tesseract.js-core-6.0.0.tgz. Package SHA-512: 1Qncm/9oKM7xgrQXZXNB+NRh19qiXGhxlrR8EwFbK5SaUbPZnS5OMtP/ghtqfd23hsr1ZvZbZjeuAGcMxd/ooA==. License: core-LICENSE.
- English recognition data from https://github.com/tesseract-ocr/tessdata_fast, downloaded 2026-10-17. eng.traineddata SHA-256: 7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2. License: language-LICENSE.

The runtime passes explicit extension-local worker/core/language paths, disables language caching and worker Blob URLs, and requests no remote assets. All four core variants are included so the engine can select compatible SIMD/LSTM builds. CSP permits WebAssembly compilation, not JavaScript eval. No host permissions or notification settings changed.
