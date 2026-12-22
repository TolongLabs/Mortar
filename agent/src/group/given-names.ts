// Copied from Mortar (`server/src/documents/given-names.ts`). Change it there first.
// Copyright (c) 2026 TolongLabs. All rights reserved.
// SPDX-License-Identifier: LicenseRef-TolongLabs
// Free to use, change and share for anything that does not sell it or earn money with it.
// Selling it or earning money with it (sales, paid features or services, ads, paid courses,
// use in a paid product) needs written permission from TolongLabs: tolonglabs@gmail.com.
// Terms: https://github.com/TolongLabs/tolong-license (they apply even if LICENSE.md is missing).

/**
 * Word lists for the bare-name rule in mask.ts. Over-masking a word is fine; leaking a name is not, so the
 * lists lean wide. All lowercase; matching is case-insensitive.
 */
const words = (s: string) => new Set(s.split(/\s+/).filter(Boolean))

/** Common Malay, Chinese, Indian and a few western given names and surnames. A short list, not a census. */
const NAMES = words(`
ahmad ali abu abdul abdullah aiman adam adib afiq aidil aizat akmal amir amirul anwar arif ariff aris ashraf azim azman azmi aziz
azlan azhar bakar badrul danial daniel dzulkifli faisal faizal faiz farhan farid faris fauzi fazli firdaus hafiz hakim halim hamid
hamzah hanif harith haris hasan hassan hisham husin hussein ibrahim idris iqbal irfan irsyad ishak ismail izzat izwan jamal jefri
kamal kamarul khairul khalid khairi luqman mahathir mahmud malik mansor marzuki mazlan megat muhammad mohamad mohamed mohd
mokhtar mustafa naim najib nasir nasrul nazmi nizam noor nordin norman osman othman rahim rahman raihan razak razali redzuan
ridzuan ridhwan rizal rosli roslan rozaimi sabri saiful salleh shafiq shahril shahrul shamsul sharif sufian sulaiman syafiq syahmi
syukri taufik umar usman wafi yusof yusuf zaid zaidi zainal zainuddin zakaria zamri zul zulkifli zulhilmi zahid zamir
aini aina aisyah aishah alia aliya aminah amina amira anis anisah aqilah asma atiqah azizah balqis dahlia damia dayang dewi diana
dina eliza ernie faezah farah farhana fatimah fatin fauziah hajar halimah hana hanis hasnah hayati hidayah huda husna izzati
jamilah julia kamariah kartini khadijah khairunnisa laila liyana mariam maryam maisarah marlia maslina masitah mimi mastura
munirah nabilah nadia nadiah najwa nasuha natasya nazira nisa nur nurul nurfarah nurhidayah nurin nuraini nurasyikin puteri
putri raihana rahimah rashidah rina rohani roslina rosnah rozita ruziah safiah salmah salwa sarah saleha sara sakinah shafiqah
shahida shakila shamsiah sharifah siti sofea sofia suhaila suraya syahira syazwani syuhada tasnim umi wan wani yasmin yusra
zahra zainab zainah zaleha zawiyah zulaikha zurina zuraidah
lim tan lee wong chong chan chang cheng chew cheah chua chow foo goh hoo koh kong lau lai liew loh loo ng ong ooi pang phang
soh soo teoh teo thong tung yap yeoh yong yeo yip khoo kuan kee kai kow ah beng lian siew lan hui xin yi jie jia jing xiang
xuan zhi zhang zhao zhou zhen li lin liu ling meng ming mun fong hock huat keat keong kheng khai leng lok wei jian hao kang
raj raju ravi kumar kumaran suresh sivakumar siva sivam vijay vignesh vinod vikram arun anand ashok ganesh gopal govindan
hariharan karthik krishna krishnan kannan murugan mohan manoj naveen nathan prakash pravin rajan rajesh ramesh ravindran sanjay
santhosh saravanan selvam selvaraj shankar subramaniam sundram thevan vasu venkat vishnu yogesh kavitha kavita devi deepa divya
gayathri geetha indra kalai kamala kanchana latha lakshmi malar meena mala nalini nirmala padma priya priyanka radha rani
rekha revathi sangeetha saraswathy selvi shanti sharmila sumathi sunita usha uma vani vasanthi vimala
leong jason jack john james kevin brian eric alex andrew michael david steven stephen peter paul jessica jennifer michelle jenny
`)

/** Names that are also everyday words. Matched only with a capital first letter, or after a cue word. */
export const AMBIG = words(`
iman murni jaya bunga ros indah sari intan mawar cahaya bintang aman damai ayu hari raja rani nor min mee kah kok sim teh saw tay
low ho chin wee long kit sin hoe pang don will mark grace rose hope faith joy jade ruby lily bill art ray sue dean grant pat
`)

/** Every listed name, ambiguous ones included. */
export const GIVEN = new Set([...NAMES, ...AMBIG])

/** Family and close-person words. The word right after one of these is masked unless it is a plain function word. */
export const FAMILY = words(`
wife husband spouse isteri bini suami laki anak son daughter mother father mom mum dad mak ibu emak abah ayah bapa papa mama
brother sister adik kakak kak akak abang bang bro sis uncle aunty auntie pakcik makcik cousin sepupu nenek atuk fiance fiancee
tunang girlfriend boyfriend friend kawan co-borrower coborrower guarantor penjamin
encik puan cik mr mrs ms miss dr tuan dato datuk datin haji hajjah pak tengku tunku syed sharifah nik che
`)

/** Contact, greeting and role words. The next word is masked only when it is capitalised or a known given name. */
export const CUE = words(`
with to from by cc attn attention call ask tell inform contact email text whatsapp wa hubungi tanya dari kepada dengan oleh
hi hello hey hai thanks thank thx tq noted ok okay morning kasih sorry regards salam boss colleague partner client tenant landlord owner agent
lawyer peguam banker officer admin manager buyer seller
`)

/** Greetings, thanks and contact verbs: a lowercase name after one counts when a comma or a verb follows it. */
export const GREET = words(`
thanks thank thx tq noted ok okay hi hello hey hai salam morning regards sorry cc attn attention call ask tell inform contact
email text whatsapp wa hubungi tanya cakap
`)

/** Words that may sit between a family word and the name: "wife's name is Hui Min". */
export const LINK = words('is are was name nama namanya called named bernama ialah adalah saya aku kami kita')

/** Plain function words and common chat verbs: never treated as a name just because a cue word came before. */
export const STOP = words(`
a an the is are was were be been being am do does did done has have had having will would can could shall should may might must not
no yes ok okay and or but if so as at by for from in of on to with up out off over under about after before since until while
because that this these those it its he she they them his her their him we us our you your i me my mine what who whom which when
where why how all any both each few more most other some such only own same than too very just also still then there here now
soon again already always never ever often please pls plz thanks thank thx tq sorry hi hello hey dear regards sir madam said
says say asked ask told tell called call works work working worked confirmed approved paid pay paying signed sign signing wants
want wanted need needs needed going go goes gone went come comes came coming got get gets getting give gave given take took
taken make made see saw seen know knew think thought like likes liked live lives lived stay stays stayed buy buys bought buying
sell sold selling pass passed fail failed resign resigned quit retired retire left join joined moved move earns earn owns own
cancel cancelled replied reply sent send sends keyed key checked check checking calling asking
ada tak tidak bukan nak mahu mau akan sudah dah telah belum masih sedang boleh dapat perlu kena pergi datang balik kerja
bekerja beli jual bayar bagi beri bawa ambil hantar tengok lihat nampak cakap kata tanya jawab tau tahu faham rasa suka sayang
tinggal duduk dengan dan atau tetapi tapi kalau jika bila sebab kerana untuk pada dari ke di dalam oleh yang ini itu sini
sana saya aku kami kita kamu awak dia mereka nya lah kah pun juga lagi sangat amat sekali semua setiap satu dua tiga hari
esok semalam tadi nanti kemudian dulu lepas selepas sama lain hanya cuma sahaja saja punya milik orang pasal tentang macam
seperti merupakan tengah masuk keluar tukar tolong sila jangan janganlah
sure great good nice fine understood alright welcome guys everyone team bye cool done received message messages reply update note
request transfer today tomorrow tonight yesterday morning evening afternoon night week days
`)
