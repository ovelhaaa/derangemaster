import {execFileSync} from 'node:child_process';
import path from 'node:path';
import * as esbuild from 'esbuild';
const source=execFileSync('git',['show','48cb4d4:web/src/worklet/rangemaster-processor.ts'],{encoding:'utf8'});
await esbuild.build({stdin:{contents:source,loader:'ts',resolveDir:path.resolve('src/worklet')},bundle:true,format:'esm',platform:'browser',target:'es2022',outfile:'public/worklet/m8-policy.js',external:['module','fs','path','url'],define:{'process.env.NODE_ENV':'"production"'}});
