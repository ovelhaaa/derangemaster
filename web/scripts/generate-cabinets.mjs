// Explicit report regeneration; npm test remains read-only for qualification data.
import * as esbuild from 'esbuild';import fs from 'node:fs';
const result=await esbuild.build({stdin:{contents:"export {cabinetReport} from './src/analysis/cabinetReport.ts';",resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'esm'});
const {cabinetReport}=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));
fs.mkdirSync('../artifacts/m81',{recursive:true});fs.writeFileSync('../artifacts/m81/cabinets.json',JSON.stringify(cabinetReport(),null,2));
