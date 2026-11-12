import { tr } from '@/i18n';
export type PickedDocument={name:string;uri:string;mimeType?:string;size?:number;file?:File};
export async function readPicked(asset:PickedDocument){if(!asset.file)throw new Error(tr('This browser did not provide a readable file.'));if(asset.file.size>10485760)throw new Error('Choose a file up to 10 MB.');return asset.file.arrayBuffer();}
export function releasePicked(_asset:PickedDocument){}
