export const UAE_EMERGENCY_SOURCE='https://u.ae/en/information-and-services/justice-safety-and-the-law/handling-emergencies';
export const UAE_CONTACTS=[{label:'Police',number:'999'},{label:'Ambulance',number:'998'},{label:'Fire / Civil Defence',number:'997'},{label:'Coastguard',number:'996'},{label:'Search and Rescue',number:'995'}] as const;
export function emergencyTel(number:string) {if(!UAE_CONTACTS.some(c=>c.number===number))throw new Error('Unknown emergency contact');return 'tel:'+number;}
export const VOLUNTEER_SOURCES=[{title:'Volunteers.ae',description:'UAE volunteering platform. Find current opportunities, requirements and registration on the official platform.',url:'https://www.volunteers.ae/en',provenance:'OFFICIAL SOURCE'}] as const;
export function verifiedSourceUrl(url:string) {return VOLUNTEER_SOURCES.some(s=>s.url===url)||url===UAE_EMERGENCY_SOURCE;}
export const VOLUNTEER_CATEGORIES=['All','Community','Health','Blood Donation','Humanitarian','Environment'] as const;
// Demonstration only: coordinates describe an illustrative map position, not a real event or venue.
export const DEMO_OPPORTUNITIES=[{id:'demo-community',title:'Example community support session',organization:'MediLoop fictional demonstration',category:'Community',latitude:24.4539,longitude:54.3773,description:'An illustrative card and map pin. No event takes place here. Registration is unavailable.',provenance:'SAMPLE / DEMO'}] as const;
