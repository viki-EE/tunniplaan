'use strict';
// Canteen menu translations (et → en, ru, uk) with a built-in dictionary: no API, no keys, same result every build.
// 1. Whole dish names (DISHES) get a proper translation.
// 2. Anything else is translated word by word: Estonian compounds are split into known parts
//    ("seene-tatrapada" → seene + tatra + pada), "…ga" means "with …".
// Words it can't translate stay in Estonian and are listed in menu.untranslated (shown in the Actions log),
// so new dishes can be added here. Lines are "estonian | english | russian | ukrainian".

const DISHES = `
hakklihakaste | Minced meat sauce | Соус из фарша | Соус із фаршу
keedetud pasta | Boiled pasta | Отварные макароны | Варені макарони
keedetud tatar | Boiled buckwheat | Отварная гречка | Варена гречка
keedetud riis | Boiled rice | Отварной рис | Варений рис
keedetud kartul | Boiled potatoes | Отварной картофель | Варена картопля
kapsas, porgand, roheline hernes | Cabbage, carrot, green peas | Капуста, морковь, зелёный горошек | Капуста, морква, зелений горошок
salatikaste | Salad dressing | Заправка для салата | Заправка для салату
rukkileiva ja sepikutoodete valik | Rye and wheat bread | Ржаной и пшеничный хлеб | Житній і пшеничний хліб
rukkileib, sepik | Rye bread, wheat bread | Ржаной хлеб, пшеничный хлеб | Житній хліб, пшеничний хліб
hibiskuse tee | Hibiscus tea | Чай каркаде | Чай каркаде
piim 2,5% | Milk 2.5% | Молоко 2,5% | Молоко 2,5%
pasta suvikõrvitsa ja tomatiga | Pasta with zucchini and tomato | Паста с кабачком и томатами | Паста з кабачком і томатами
kanapihv | Chicken patty | Куриная котлета | Куряча котлета
kartulipüree | Mashed potatoes | Картофельное пюре | Картопляне пюре
bešamellkaste | Béchamel sauce | Соус бешамель | Соус бешамель
hiinakapsas, tomat, kaalikas | Chinese cabbage, tomato, swede | Пекинская капуста, помидор, брюква | Пекінська капуста, помідор, бруква
seemnesegu | Seed mix | Смесь семян | Суміш насіння
läätse-köögiviljakotlet | Lentil and vegetable cutlet | Котлета из чечевицы и овощей | Котлета із сочевиці та овочів
kodune seljanka | Homemade solyanka | Домашняя солянка | Домашня солянка
karamellimagustoit marjamoosiga | Caramel pudding with berry jam | Карамельный десерт с ягодным вареньем | Карамельний десерт з ягідним варенням
valge peakapsas | White cabbage | Белокочанная капуста | Білокачанна капуста
rassolnik kruubiga | Rassolnik with pearl barley | Рассольник с перловкой | Розсольник з перловкою
ahjus küpsetatud kala koore ja juustuga | Oven-baked fish with cream and cheese | Рыба, запечённая со сливками и сыром | Риба, запечена з вершками та сиром
koorekaste | Cream sauce | Сливочный соус | Вершковий соус
valge redis, porgand, kurk | White radish, carrot, cucumber | Белая редька, морковь, огурец | Біла редька, морква, огірок
seene-tatrapada | Mushroom and buckwheat stew | Гречка с грибами | Гречка з грибами
ühepajatoit | One-pot stew | Рагу | Рагу
kapsas, punane peet, paprika | Cabbage, beetroot, bell pepper | Капуста, свёкла, сладкий перец | Капуста, буряк, солодкий перець
mahlajook | Juice drink | Сокосодержащий напиток | Соковий напій
aedviljahautis ubadega | Vegetable stew with beans | Овощное рагу с бобами | Овочеве рагу з бобами
hakkliha-pastaroog | Pasta with minced meat | Макароны с фаршем | Макарони з фаршем
värske juurviljasalat | Fresh vegetable salad | Салат из свежих овощей | Салат зі свіжих овочів
kodune praad | Homemade roast | Домашнее жаркое | Домашня печеня
lihasupp köögiviljadega | Meat soup with vegetables | Мясной суп с овощами | М'ясний суп з овочами
kaerahelbepuder moosiga | Oatmeal with jam | Овсяная каша с вареньем | Вівсяна каша з варенням
kala-riisiroog | Fish and rice | Рыба с рисом | Риба з рисом
maitsevesi | Flavoured water | Ароматизированная вода | Ароматизована вода
kanasupp | Chicken soup | Куриный суп | Курячий суп
hernesupp | Pea soup | Гороховый суп | Гороховий суп
kalasupp | Fish soup | Рыбный суп | Рибний суп
seenesupp | Mushroom soup | Грибной суп | Грибний суп
köögiviljasupp | Vegetable soup | Овощной суп | Овочевий суп
frikadellisupp | Meatball soup | Суп с фрикадельками | Суп із фрикадельками
piimasupp | Milk soup | Молочный суп | Молочний суп
kapsasupp | Cabbage soup | Щи | Капусняк
borš | Borscht | Борщ | Борщ
kana-riisipada | Chicken and rice stew | Рагу из курицы с рисом | Рагу з курки з рисом
plov | Pilaf | Плов | Плов
guljašš | Goulash | Гуляш | Гуляш
strooganov | Stroganoff | Бефстроганов | Бефстроганов
lihapallid | Meatballs | Тефтели | Тефтелі
kalapulgad | Fish sticks | Рыбные палочки | Рибні палички
hautatud kapsas | Braised cabbage | Тушёная капуста | Тушкована капуста
ahjukartul | Oven-baked potatoes | Запечённый картофель | Запечена картопля
pannkoogid | Pancakes | Блины | Млинці
pannkoogid moosiga | Pancakes with jam | Блины с вареньем | Млинці з варенням
kohupiimavorm | Curd bake | Творожная запеканка | Сирна запіканка
riisipuder | Rice porridge | Рисовая каша | Рисова каша
mannapuder | Semolina porridge | Манная каша | Манна каша
tatrapuder | Buckwheat porridge | Гречневая каша | Гречана каша
hirsipuder | Millet porridge | Пшённая каша | Пшоняна каша
kaerahelbepuder | Oatmeal | Овсяная каша | Вівсяна каша
kissell | Kissel | Кисель | Кисіль
kompott | Compote | Компот | Компот
hiinakapsa-paprikasalat | Chinese cabbage and bell pepper salad | Салат из пекинской капусты и паприки | Салат із пекінської капусти та паприки
kapsa-porgandisalat | Cabbage and carrot salad | Салат из капусты и моркови | Салат з капусти та моркви
kartuli-hakkliharoog | Potato and minced meat dish | Блюдо из картофеля и фарша | Страва з картоплі та фаршу
kodune kotlet | Homemade cutlet | Домашняя котлета | Домашня котлета
koorene kanakaste | Creamy chicken sauce | Сливочный соус с курицей | Вершковий соус з куркою
kurgi-tomatisalat | Cucumber and tomato salad | Салат из огурцов и помидоров | Салат з огірків і помідорів
müsli piimaga | Muesli with milk | Мюсли с молоком | Мюслі з молоком
piimakaste | Milk sauce | Молочный соус | Молочний соус
pilaff | Pilaf | Плов | Плов
porgandi-valgeredisesalat | Carrot and white radish salad | Салат из моркови и белой редьки | Салат з моркви та білої редьки
talupojasupp maitserohelisega | Farmer's soup with herbs | Крестьянский суп с зеленью | Селянський суп із зеленню
`;

// Words and compound parts (nominative and genitive stems). English is written as it reads in front of a noun.
const WORDS = `
hakkliha | minced meat | фарш | фарш
sea- ja veisehakkliha | pork and beef mince | свино-говяжий фарш | свинячо-яловичий фарш
seahakkliha | minced pork | свиной фарш | свинячий фарш
veisehakkliha | minced beef | говяжий фарш | яловичий фарш
broilerihakkliha | minced chicken | куриный фарш | курячий фарш
kanahakkliha | minced chicken | куриный фарш | курячий фарш
sealiha | pork | свинина | свинина
koib | drumstick | голень | гомілка
koivad | drumsticks | голени | гомілки
kints | leg | окорочок | стегно
kintsuliha | thigh meat | мясо бедра | м'ясо стегна
file | fillet | филе | філе
filee | fillet | филе | філе
veiseliha | beef | говядина | яловичина
kanaliha | chicken | курятина | курятина
kana | chicken | курица | курка
broileri | chicken | курица | курка
kanafilee | chicken fillet | куриное филе | куряче філе
liha | meat | мясо | м'ясо
lihapallid | meatballs | тефтели | тефтелі
frikadellid | meatballs | фрикадельки | фрикадельки
viinerid | sausages | сосиски | сосиски
vorst | sausage | колбаса | ковбаса
sink | ham | ветчина | шинка
maasink | smoked ham | копчёная ветчина | копчена шинка
peekon | bacon | бекон | бекон
kala | fish | рыба | риба
merluusifilee | hake fillet | филе хека | філе хека
merluus | hake | хек | хек
lõhe | salmon | лосось | лосось
tursk | cod | треска | тріска
tuunikala | tuna | тунец | тунець
muna | egg | яйцо | яйце
munad | eggs | яйца | яйця
piim | milk | молоко | молоко
piima | milk | молоко | молоко
hapukoor | sour cream | сметана | сметана
koor | cream | сливки | вершки
koore | cream | сливки | вершки
rõõskkoor | cream | сливки | вершки
toidukoor | cooking cream | кулинарные сливки | кулінарні вершки
vahukoor | whipped cream | взбитые сливки | збиті вершки
juust | cheese | сыр | сир
juustu | cheese | сыр | сир
kohupiim | curd | творог | кисломолочний сир
kohupiima | curd | творог | кисломолочний сир
või | butter | сливочное масло | вершкове масло
jogurt | yogurt | йогурт | йогурт
keefir | kefir | кефир | кефір
nisujahu | wheat flour | пшеничная мука | пшеничне борошно
jahu | flour | мука | борошно
kaerahelbed | oat flakes | овсяные хлопья | вівсяні пластівці
kaerahelbe | oat | овсяные хлопья | вівсяні пластівці
kaera | oat | овёс | овес
odrakruup | pearl barley | перловка | перловка
kruup | groats | крупа | крупа
kruubi | barley | перловка | перловка
tatar | buckwheat | гречка | гречка
tatra | buckwheat | гречка | гречка
riis | rice | рис | рис
riisi | rice | рис | рис
pasta | pasta | макароны | макарони
makaronid | macaroni | макароны | макарони
manna | semolina | манка | манка
kartulitärklis | potato starch | картофельный крахмал | картопляний крохмаль
leib | bread | хлеб | хліб
leiva | bread | хлеб | хліб
rukkileib | rye bread | ржаной хлеб | житній хліб
sepik | wheat bread | пшеничный хлеб | пшеничний хліб
sai | white bread | белый хлеб | білий хліб
kartul | potato | картофель | картопля
kartuli | potato | картофель | картопля
sibul | onion | лук | цибуля
sibula | onion | лук | цибуля
porgand | carrot | морковь | морква
porgandi | carrot | морковь | морква
kapsas | cabbage | капуста | капуста
kapsa | cabbage | капуста | капуста
peakapsas | white cabbage | белокочанная капуста | білокачанна капуста
hiinakapsas | Chinese cabbage | пекинская капуста | пекінська капуста
hapukapsas | sauerkraut | квашеная капуста | квашена капуста
lillkapsas | cauliflower | цветная капуста | цвітна капуста
brokoli | broccoli | брокколи | броколі
kaalikas | swede | брюква | бруква
peet | beetroot | свёкла | буряк
punane peet | beetroot | свёкла | буряк
kurk | cucumber | огурец | огірок
soolakurk | pickled cucumber | солёный огурец | солоний огірок
tomat | tomato | помидор | помідор
tomati | tomato | томат | томат
purustatud tomat | crushed tomatoes | измельчённые томаты | подрібнені томати
pasta purustatud tomat | pasta, crushed tomatoes | макароны, измельчённые томаты | макарони, подрібнені томати
tomatipasta | tomato paste | томатная паста | томатна паста
paprika | bell pepper | сладкий перец | солодкий перець
suvikõrvits | zucchini | кабачок | кабачок
suvikõrvitsa | zucchini | кабачок | кабачок
kõrvits | pumpkin | тыква | гарбуз
küüslauk | garlic | чеснок | часник
hernes | peas | горошек | горошок
herne | pea | горох | горох
roheline hernes | green peas | зелёный горошек | зелений горошок
põlduba | broad beans | бобы | боби
oad | beans | фасоль | квасоля
ubade | beans | бобы | боби
läätsed | lentils | чечевица | сочевиця
läätse | lentil | чечевица | сочевиця
redis | radish | редис | редиска
valge redis | white radish | белая редька | біла редька
seen | mushroom | грибы | гриби
seene | mushroom | грибы | гриби
seened | mushrooms | грибы | гриби
šampinjon | champignons | шампиньоны | печериці
mais | corn | кукуруза | кукурудза
köögiviljad | vegetables | овощи | овочі
köögivilja | vegetable | овощи | овочі
köögiviljade | vegetables | овощи | овочі
juurvili | vegetables | овощи | овочі
juurvilja | vegetable | овощи | овочі
aedvili | vegetables | овощи | овочі
aedvilja | vegetable | овощи | овочі
till | dill | укроп | кріп
petersell | parsley | петрушка | петрушка
maitseroheline | herbs | зелень | зелень
õun | apple | яблоко | яблуко
õuna | apple | яблоко | яблуко
pirn | pear | груша | груша
banaan | banana | банан | банан
apelsin | orange | апельсин | апельсин
mandariin | tangerine | мандарин | мандарин
kiivi | kiwi | киви | ківі
ploom | plum | слива | слива
viinamarjad | grapes | виноград | виноград
marjad | berries | ягоды | ягоди
marja | berry | ягоды | ягоди
moos | jam | варенье | варення
moosi | jam | варенье | варення
sool | salt | соль | сіль
pipar | pepper | перец | перець
suhkur | sugar | сахар | цукор
toiduõli | cooking oil | растительное масло | олія
õli | oil | масло | олія
mahl | juice | сок | сік
mahla | juice | сок | сік
õunamahl | apple juice | яблочный сок | яблучний сік
õunaäädikas | apple cider vinegar | яблочный уксус | яблучний оцет
äädikas | vinegar | уксус | оцет
päevalilleseemned | sunflower seeds | семечки подсолнечника | насіння соняшнику
kõrvitsaseemned | pumpkin seeds | тыквенные семечки | гарбузове насіння
seedermänniseemned | pine nuts | кедровые орешки | кедрові горіхи
seedemänniseemned | pine nuts | кедровые орешки | кедрові горіхи
seemned | seeds | семена | насіння
seemne | seed | семена | насіння
karamell | caramel | карамель | карамель
karamelli | caramel | карамель | карамель
vesi | water | вода | вода
tee | tea | чай | чай
kaste | sauce | соус | соус
kastme | sauce | соус | соус
supp | soup | суп | суп
pada | stew | рагу | рагу
roog | dish | блюдо | страва
praad | roast | жаркое | печеня
hautis | stew | рагу | рагу
pihv | patty | котлета | котлета
kotlet | cutlet | котлета | котлета
püree | mash | пюре | пюре
puder | porridge | каша | каша
vorm | bake | запеканка | запіканка
magustoit | dessert | десерт | десерт
jook | drink | напиток | напій
toit | dish | блюдо | страва
segu | mix | смесь | суміш
salat | salad | салат | салат
pallid | balls | шарики | кульки
pulgad | sticks | палочки | палички
valik | selection | ассорти | асорті
kook | cake | пирог | пиріг
pirukas | pie | пирожок | пиріжок
kissell | kissel | кисель | кисіль
kompott | compote | компот | компот
seljanka | solyanka | солянка | солянка
rassolnik | rassolnik | рассольник | розсольник
keedetud | boiled | отварной | варений
küpsetatud | baked | запечённый | запечений
ahjus | oven- | в духовке | в духовці
praetud | fried | жареный | смажений
hautatud | braised | тушёный | тушкований
kodune | homemade | домашний | домашній
värske | fresh | свежий | свіжий
valge | white | белый | білий
punane | red | красный | червоний
roheline | green | зелёный | зелений
ja | and | и | і
ning | and | и | і
`;

const NOTES = [
  [/PRIA koolikava toetuse raames/i, 'Dairy products are given to grades 1–9 and fruit and vegetables to grades 1–6 under the PRIA school scheme.', 'В рамках школьной программы PRIA молочные продукты получают ученики 1–9 классов, а фрукты и овощи — ученики 1–6 классов.', 'У межах шкільної програми PRIA молочні продукти отримують учні 1–9 класів, а фрукти й овочі — учні 1–6 класів.'],
  [/allergeenide kohta saab söökla peakokalt/i, 'Ask the canteen’s head chef about allergens in the food.', 'Информацию об аллергенах в блюдах можно получить у шеф-повара столовой.', 'Інформацію про алергени в стравах можна отримати в шеф-кухаря їдальні.'],
];
const LEGEND = {
  L: ['lactose', 'лактоза', 'лактоза'], M: ['egg', 'яйцо', 'яйце'], G: ['gluten', 'глютен', 'глютен'], SL: ['celery', 'сельдерей', 'селера'],
  SN: ['mustard', 'горчица', 'гірчиця'], T: ['vegetarian', 'вегетарианское', 'вегетаріанське'], PT: ['portion product', 'порционное изделие', 'порційний виріб'],
  PR: ['school scheme (PRIA): dairy for grades 1–9, fruit and vegetables for grades 1–6', 'школьная программа (PRIA): молочное для 1–9 классов, фрукты и овощи для 1–6 классов', 'шкільна програма (PRIA): молочне для 1–9 класів, фрукти й овочі для 1–6 класів'],
};

const LANGS = ['en', 'ru', 'uk'];
const table = (src) => new Map(src.trim().split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((r) => r.length === 4).map(([et, ...tr]) => [et.toLowerCase(), tr]));
const DISH = table(DISHES), WORD = table(WORDS);
// scripts/menu-vocab.txt: every dish name (and ingredient word) in the menu archive, written out once; the archive run
// adds new ones by machine (lines ending "| mt"). DISHES above win where both have a name.
const VOCAB = require('path').join(__dirname, 'menu-vocab.txt');
function readVocab(file = VOCAB) {
  const out = { dishes: new Map(), words: new Map() }; let sec = 'dishes';
  if (!require('fs').existsSync(file)) return out;
  for (const l of require('fs').readFileSync(file, 'utf8').split('\n')) {
    const tl = l.trim(); if (!tl || tl.startsWith('#')) continue;
    if (/^\[(dishes|words)\]$/.test(tl)) { sec = tl.slice(1, -1); continue; }
    const r = tl.split('|').map((x) => x.trim()); if (r.length < 4 || r.slice(0, 4).some((x) => !x)) continue;
    out[sec].set(r[0].toLowerCase(), { tr: r.slice(1, 4), mt: r[4] === 'mt' });
  }
  return out;
}
{ const v = readVocab(); for (const [k, x] of v.dishes) if (!DISH.has(k)) DISH.set(k, x.tr); for (const [k, x] of v.words) if (!WORD.has(k)) WORD.set(k, x.tr); }
const STEMS = [...WORD.keys()].filter((k) => !/\s/.test(k)).sort((a, b) => b.length - a.length);
const norm = (s) => String(s).toLowerCase().replace(/\s+/g, ' ').replace(/\s*%/g, '%').trim();
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// One word → [en, ru, uk] or null. Handles compounds ("kaerahelbepuder", "läätse-köögiviljakotlet").
function word(w) {
  const k = w.toLowerCase();
  if (WORD.has(k)) return { parts: [WORD.get(k)] };
  if (/[dt]e$/.test(k) && k.length > 4) { const r = word(k.slice(0, -2)); if (r) return r; } // plural genitive: marjade → marja
  const parts = [];
  let rest = k.replace(/-/g, '');
  while (rest) {
    const s = STEMS.find((x) => rest.startsWith(x.replace(/-/g, '')) && x.length >= 3);
    if (!s) return null;
    parts.push(WORD.get(s)); rest = rest.slice(s.replace(/-/g, '').length);
  }
  return parts.length ? { parts } : null;
}
// Parts → text. English: modifiers then head ("mushroom buckwheat stew"). Russian/Ukrainian: "head (modifiers)".
function joinParts(parts, li) {
  if (li === 0 || parts.length === 1) return parts.map((p) => p[li]).join(' ');
  const head = parts[parts.length - 1][li], mods = parts.slice(0, -1).map((p) => p[li]);
  return `${head} (${mods.join(', ')})`;
}

// A dish name or an ingredient → { en, ru, uk, ok } (ok = every word was known).
function phrase(text, unknown) {
  const k = norm(text);
  if (DISH.has(k)) { const [en, ru, uk] = DISH.get(k); return { en, ru, uk, ok: true }; }
  if (WORD.has(k)) { const [en, ru, uk] = WORD.get(k); return { en, ru, uk, ok: true }; }
  // "X / Y / Z" (or "X/Y"): either of them, each translated
  if (/\s\/\s|(?<=\p{L})\/(?=\p{L})/u.test(text)) { // "Tee/suhkur" too, never "50/50"
    const xs = text.split(/\s+\/\s+|(?<=\p{L})\/(?=\p{L})/u).map((x) => phrase(x, unknown));
    const out = { ok: xs.every((x) => x.ok) }; LANGS.forEach((l) => { out[l] = xs.map((x, i) => (i ? x[l].charAt(0).toLowerCase() + x[l].slice(1) : x[l])).join(' / '); }); return out;
  }
  // comma lists: translate each item
  if (/,\s/.test(text)) {
    const xs = text.split(/,\s+/).map((x) => phrase(x, unknown));
    const out = { ok: xs.every((x) => x.ok) }; LANGS.forEach((l) => { out[l] = xs.map((x, i) => (i ? x[l].charAt(0).toLowerCase() + x[l].slice(1) : x[l])).join(', '); }); return out;
  }
  const toks = text.trim().split(/\s+/);
  // "X Y-ga" / "X Y ja Z-ga" → X with (Y and Z)
  let withAt = -1;
  const last = toks[toks.length - 1];
  if (toks.length > 1 && /ga$/i.test(last) && word(last.slice(0, -2))) {
    withAt = toks.length - 1;
    while (withAt >= 2 && /^(ja|ning)$/i.test(toks[withAt - 1])) withAt -= 2;
  }
  let ok = true;
  const tr = (ts) => ts.map((t) => {
    if (/^[\d.,]+%?$/.test(t)) return [t.replace(',', '.'), t, t];
    const base = /ga$/i.test(t) && !WORD.has(t.toLowerCase()) && word(t.slice(0, -2)) ? t.slice(0, -2) : t;
    const w = word(base);
    if (!w) { ok = false; unknown.add(t.toLowerCase()); return [t, t, t]; }
    return LANGS.map((_, li) => joinParts(w.parts, li));
  });
  const head = tr(withAt > 0 ? toks.slice(0, withAt) : toks), mods = withAt > 0 ? tr(toks.slice(withAt)) : null;
  const out = { ok };
  LANGS.forEach((l, li) => {
    let s = head.map((x) => x[li]).join(' ').replace('oven- baked', 'oven-baked');
    if (mods) s += li === 0 ? ' with ' + mods.map((x) => x[0]).join(' ') : ', ' + mods.map((x) => x[li]).filter((x) => !/^(и|і)$/.test(x)).join(', ');
    out[l] = cap(s);
  });
  return out;
}

// Adds .tr = { en: { name, info }, ru, uk } to every dish, translated legend + notes per week, and menu.untranslated.
function translateMenu(menu) {
  const unknown = new Set(), fallback = new Set();
  for (const w of (menu && menu.weeks) || []) {
    for (const day of w.days || []) for (const x of day || []) {
      if (!x || typeof x !== 'object') continue;
      const n = phrase(x.name, unknown), inf = x.info ? phrase(x.info, unknown) : null;
      x.tr = Object.fromEntries(LANGS.map((l) => [l, { name: cap(n[l]), info: inf ? inf[l].charAt(0).toLowerCase() + inf[l].slice(1) : '' }]));
      if (!n.ok || (inf && !inf.ok)) x.approx = true;
      if (!DISH.has(norm(x.name)) && !WORD.has(norm(x.name))) fallback.add(x.name);
    }
    if (w.legend || w.notes) {
      w.tr = Object.fromEntries(LANGS.map((l, li) => [l, {
        legend: Object.fromEntries(Object.entries(w.legend || {}).map(([c, v]) => [c, LEGEND[c] ? LEGEND[c][li] : v])),
        notes: (w.notes || []).map((s) => s.split(/(?<=\.)\s+(?=[A-ZÕÄÖÜ])/).map((x) => { const m = NOTES.find(([re]) => re.test(x)); return m ? m[li + 1] : x; }).join(' ')),
      }]));
    }
  }
  menu.untranslated = [...unknown].sort(); // words kept in Estonian
  menu.wordByWord = [...fallback].sort(); // dishes translated word by word (worth adding to DISHES)
  return menu;
}

// Dishes the dictionary doesn't know get a machine translation, so a new week needs no one to add words by hand:
// every dish name that isn't in DISHES, and ingredient lists with unknown words. MyMemory's free API (no key;
// MT_EMAIL raises the daily quota), one request per text and language, and each text only once: translations are
// kept in menu.json (`mt`) and reused by the next build. Anything that fails keeps the word-by-word version.
const MT_URL = () => process.env.MT_URL || 'https://api.mymemory.translated.net/get';
async function myMemory(text, lang) {
  const u = `${MT_URL()}?q=${encodeURIComponent(text)}&langpair=et|${lang}${process.env.MT_EMAIL ? '&de=' + encodeURIComponent(process.env.MT_EMAIL) : ''}`;
  const r = await fetch(u, { headers: { 'user-agent': 'tunniplaan-build (github.com/viki-EE/tunniplaan)' }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  if (j.quotaFinished || Number(j.responseStatus) !== 200) throw new Error(`quota/status ${j.responseStatus}: ${String(j.responseDetails || '').slice(0, 80)}`);
  return String((j.responseData && j.responseData.translatedText) || '');
}
// A usable translation: some text, not an error message from the service, not just the Estonian back.
const usable = (src, out) => !!out && out.length < src.length * 4 + 20 && !/MYMEMORY|QUERY LENGTH|INVALID|LIMIT|PLEASE SELECT/i.test(out) && (out.toLowerCase() !== src.toLowerCase() || (src.length <= 6 && !/[^\x00-\x7f]/.test(src))); // "Melon" may stay "Melon"
async function machineTranslate(menu, { prev = null, translate = myMemory, budgetMs = 90000 } = {}) {
  const cache = Object.assign({}, (prev && prev.mt) || {}), used = {}, done = [], start = Date.now();
  let broken = null;
  const get = async (src) => {
    const k = norm(src);
    if (cache[k] && LANGS.every((l) => cache[k][l])) return (used[k] = cache[k]);
    if (broken || Date.now() - start > budgetMs) return null;
    const out = {};
    for (const l of LANGS) {
      try { const t = (await translate(src, l)).trim(); if (!usable(src, t)) return null; out[l] = t; }
      catch (e) { broken = e.message; return null; }
    }
    done.push(src);
    return (used[k] = cache[k] = out);
  };
  const left = new Set(), byWord = new Set(); // words still in Estonian, dishes still word by word
  for (const w of (menu && menu.weeks) || []) for (const day of w.days || []) for (const x of day || []) {
    if (!x || typeof x !== 'object' || !x.tr) continue;
    const k = norm(x.name);
    let nameOk = DISH.has(k) || WORD.has(k);
    if (!nameOk) {
      const t = await get(x.name);
      if (t) { LANGS.forEach((l) => { x.tr[l].name = cap(t[l]); }); x.mt = true; nameOk = true; }
      else { byWord.add(x.name); nameOk = phrase(x.name, left).ok; }
    }
    let infoOk = true;
    if (x.info && !phrase(x.info, new Set()).ok) {
      const t = await get(x.info);
      if (t) { LANGS.forEach((l) => { x.tr[l].info = t[l].charAt(0).toLowerCase() + t[l].slice(1); }); x.mt = true; }
      else { phrase(x.info, left); infoOk = false; }
    }
    if (nameOk && infoOk) delete x.approx; else x.approx = true;
  }
  menu.mt = used; // only what this menu uses, so the file doesn't grow forever
  menu.machine = done; // translated by machine in this build
  if (broken) menu.mtError = broken;
  menu.untranslated = [...left].sort();
  menu.wordByWord = [...byWord].sort();
  return menu;
}

// New dish names and ingredient words (not in DISHES/WORDS/the vocabulary) → machine translated and added to
// scripts/menu-vocab.txt with "| mt", so they're translated the same way in every later build (menu-archive.js).
async function growVocab(names, words, { translate = myMemory, file = VOCAB, budgetMs = 240000 } = {}) {
  const start = Date.now(), added = [], k = (x) => norm(x);
  // lists ("Kapsas, porgand, till", "a / b", "a/b") the dictionary already translates item by item need no line of their own
  const list = (x) => /,\s|\s\/\s|(?<=\p{L})\/(?=\p{L})/u.test(x) && phrase(x, new Set()).ok;
  const need = (map, xs) => [...new Set(xs.map((x) => String(x).trim()).filter(Boolean))].filter((x) => !map.has(k(x)) && !(map === DISH && (WORD.has(k(x)) || list(x))));
  const one = async (src) => { const out = []; for (const l of LANGS) { const t = (await translate(src, l)).trim(); if (!usable(src, t)) return null; out.push(t); } return out; };
  const lines = { dishes: [], words: [] };
  for (const [sec, map, xs] of [['dishes', DISH, need(DISH, names)], ['words', WORD, need(WORD, words)]]) for (const src of xs) {
    if (Date.now() - start > budgetMs) break;
    let tr = null; try { tr = await one(src); } catch (e) { break; }
    if (!tr) continue;
    map.set(k(src), tr); lines[sec].push(`${k(src)} | ${tr.map((x) => x.replace(/\|/g, '/')).join(' | ')} | mt`); added.push(src);
  }
  if (added.length) {
    const fs = require('fs'); let text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '[dishes]\n';
    if (!/^\[words\]$/m.test(text)) text = text.replace(/\n*$/, '\n\n[words]\n');
    const [d, w] = text.split(/^\[words\]$/m);
    text = `${d.replace(/\n*$/, '\n')}${lines.dishes.map((x) => x + '\n').join('')}\n[words]${w.replace(/\n*$/, '\n')}${lines.words.map((x) => x + '\n').join('')}`;
    fs.writeFileSync(file, text);
  }
  return added;
}

module.exports = { translateMenu, machineTranslate, growVocab, readVocab, phrase, usable, norm };
