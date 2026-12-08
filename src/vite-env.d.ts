/// <reference types="vite/client" />

/** Verdadeiro somente no build da demonstração local (`--mode demo` ou `VITE_HAMMER_DEMO=1`). */
declare const __HAMMER_DEMO__: boolean
/** Versão do aplicativo, lida do package.json na compilação. */
declare const __HAMMER_VERSION__: string
