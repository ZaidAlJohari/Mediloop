import { File,Paths } from 'expo-file-system';
import type { PickedDocument } from './picked-file';
export async function readPicked(asset:PickedDocument){const file=new File(asset.uri);if(file.size>10485760)throw new Error('Choose a file up to 10 MB.');return file.arrayBuffer();}
export function releasePicked(asset:PickedDocument){if(asset.uri.startsWith(Paths.cache.uri)){try{new File(asset.uri).delete();}catch{/* Best effort removal of picker cache only; never log a medical filename. */}}}
