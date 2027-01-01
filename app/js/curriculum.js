// Drill content. Taiwan Mandarin (Guoyu) readings, traditional characters.
// Each item is "characters|pinyin|English". Pinyin syllables are separated by spaces.
// 不 and 一 are written with the tone they are actually said with; third-tone
// changes are worked out by the app.
//
// Order follows what the research on tone teaching supports: single tones first,
// then tone pairs (where most real errors live), then tone changes, then the
// consonants and vowels English speakers confuse, drilled as minimal pairs,
// and finally connected speech.

const U = (id, title, blurb, drills) => ({ id, title, blurb, drills });
const D = (id, title, kind, note, items, focus) => ({ id, title, kind, note, focus, raw: items });

export const UNITS = [
  U('tones', 'Single tones', 'One syllable at a time. Get each shape clean before combining them.', [
    D('t-ma', 'All the tones on one syllable', 'tone', 'The same sound with every tone. Exaggerate the shapes.', [
      '媽|mā|mother', '麻|má|hemp', '馬|mǎ|horse', '罵|mà|to scold', '嗎|ma|(question word)',
      '湯|tāng|soup', '糖|táng|sugar', '躺|tǎng|to lie down', '燙|tàng|scalding hot',
      '妻|qī|wife', '騎|qí|to ride', '起|qǐ|to rise', '氣|qì|air',
    ]),
    D('t-1', 'Tone 1: high and level', 'tone', '', [
      '一|yī|one', '三|sān|three', '七|qī|seven', '八|bā|eight', '他|tā|he', '喝|hē|to drink', '高|gāo|tall', '書|shū|book',
    ]),
    D('t-2', 'Tone 2: rising', 'tone', '', [
      '十|shí|ten', '人|rén|person', '來|lái|to come', '茶|chá|tea', '忙|máng|busy', '錢|qián|money', '學|xué|to study', '紅|hóng|red',
    ]),
    D('t-3', 'Tone 3: low', 'tone', '', [
      '五|wǔ|five', '九|jiǔ|nine', '我|wǒ|I, me', '你|nǐ|you', '好|hǎo|good', '小|xiǎo|small', '水|shuǐ|water', '買|mǎi|to buy',
    ]),
    D('t-4', 'Tone 4: falling', 'tone', '', [
      '四|sì|four', '六|liù|six', '二|èr|two', '是|shì|to be', '大|dà|big', '去|qù|to go', '看|kàn|to look', '賣|mài|to sell',
    ]),
    D('t-23', 'Tone 2 or tone 3?', 'tone', 'The pair learners mix up most. Tone 2 climbs, tone 3 stays low.', [
      '埋|mái|to bury', '買|mǎi|to buy', '國|guó|country', '果|guǒ|fruit', '魚|yú|fish', '雨|yǔ|rain',
      '十|shí|ten', '使|shǐ|to make, to cause', '油|yóu|oil', '有|yǒu|to have', '來|lái|to come', '老|lǎo|old',
    ]),
    D('t-14', 'Tone 1 or tone 4?', 'tone', 'Both start high. Tone 1 stays there, tone 4 drops.', [
      '書|shū|book', '樹|shù|tree', '湯|tāng|soup', '燙|tàng|scalding hot', '八|bā|eight', '爸|bà|dad',
      '天|tiān|sky, day', '店|diàn|shop', '三|sān|three', '散|sàn|to scatter', '飛|fēi|to fly', '費|fèi|fee',
    ]),
  ]),

  U('pairs', 'Tone pairs', 'Every two-tone combination, in real words. This is where tones become usable.', [
    D('p-1', 'Starting on tone 1', 'tone', '', [
      '今天|jīn tiān|today', '咖啡|kā fēi|coffee', '飛機|fēi jī|airplane',
      '中國|zhōng guó|China', '歡迎|huān yíng|welcome', '當然|dāng rán|of course',
      '喝水|hē shuǐ|to drink water', '機場|jī chǎng|airport', '身體|shēn tǐ|body',
      '高興|gāo xìng|happy', '吃飯|chī fàn|to eat a meal', '音樂|yīn yuè|music',
    ]),
    D('p-2', 'Starting on tone 2', 'tone', '', [
      '明天|míng tiān|tomorrow', '房間|fáng jiān|room', '時間|shí jiān|time',
      '銀行|yín háng|bank', '學習|xué xí|to study', '同學|tóng xué|classmate',
      '沒有|méi yǒu|to not have', '牛奶|niú nǎi|milk', '蘋果|píng guǒ|apple',
      '學校|xué xiào|school', '一定|yí dìng|definitely', '不要|bú yào|do not want',
    ]),
    D('p-3', 'Starting on tone 3', 'tone', 'Before another syllable, tone 3 is just low. No rise.', [
      '老師|lǎo shī|teacher', '手機|shǒu jī|mobile phone', '好吃|hǎo chī|tasty',
      '美國|měi guó|United States', '女孩|nǚ hái|girl', '旅行|lǚ xíng|to travel',
      '你好|nǐ hǎo|hello', '水果|shuǐ guǒ|fruit', '可以|kě yǐ|can, may',
      '好看|hǎo kàn|good-looking', '可愛|kě ài|cute', '米飯|mǐ fàn|cooked rice',
    ]),
    D('p-4', 'Starting on tone 4', 'tone', '', [
      '上班|shàng bān|to go to work', '蛋糕|dàn gāo|cake', '麵包|miàn bāo|bread',
      '問題|wèn tí|question', '大學|dà xué|university', '上學|shàng xué|to go to school',
      '電腦|diàn nǎo|computer', '下雨|xià yǔ|to rain', '報紙|bào zhǐ|newspaper',
      '再見|zài jiàn|goodbye', '電話|diàn huà|telephone', '現在|xiàn zài|now',
    ]),
    D('p-5', 'Ending on a neutral tone', 'tone', 'The second syllable is short and light.', [
      '媽媽|mā ma|mom', '哥哥|gē ge|older brother', '桌子|zhuō zi|table',
      '什麼|shén me|what', '名字|míng zi|name', '孩子|hái zi|child',
      '我們|wǒ men|we, us', '姊姊|jiě jie|older sister', '椅子|yǐ zi|chair',
      '謝謝|xiè xie|thank you', '爸爸|bà ba|dad', '弟弟|dì di|younger brother',
    ]),
  ]),

  U('changes', 'Tone changes', 'Tones that shift depending on their neighbours, and where Taiwan differs from the mainland.', [
    D('c-33', 'Two third tones in a row', 'tone', 'The first third tone is said as tone 2. The spelling does not change.', [
      '你好|nǐ hǎo|hello', '很好|hěn hǎo|very good', '可以|kě yǐ|can, may', '水果|shuǐ guǒ|fruit',
      '手錶|shǒu biǎo|wristwatch', '老闆|lǎo bǎn|boss', '我很好|wǒ hěn hǎo|I am fine', '我也很好|wǒ yě hěn hǎo|I am fine too',
    ]),
    D('c-bu', '不: bù or bú', 'tone', '不 is bù, but rises to bú before a fourth tone.', [
      '不是|bú shì|is not', '不對|bú duì|not right', '不會|bú huì|cannot', '不用|bú yòng|no need',
      '不好|bù hǎo|not good', '不吃|bù chī|not eat', '不行|bù xíng|will not do', '不客氣|bú kè qì|you are welcome',
    ]),
    D('c-yi', '一: yī, yí or yì', 'tone', '一 is yí before a fourth tone, yì before the others, and yī when counting or at the end.', [
      '一個|yí ge|one (of something)', '一樣|yí yàng|the same', '一下|yí xià|a moment', '一起|yì qǐ|together',
      '一點|yì diǎn|a little', '一天|yì tiān|one day', '一年|yì nián|one year', '第一|dì yī|first',
    ]),
    D('c-tw', 'Taiwan keeps the full tone', 'tone', 'The mainland standard makes the second syllable of these words neutral. In Taiwan it keeps its tone.', [
      '學生|xué shēng|student', '朋友|péng yǒu|friend', '喜歡|xǐ huān|to like', '認識|rèn shì|to know (someone)',
      '知道|zhī dào|to know', '衣服|yī fú|clothes', '先生|xiān shēng|Mr., husband', '時候|shí hòu|time, moment',
      '告訴|gào sù|to tell', '便宜|pián yí|cheap', '客氣|kè qì|polite',
    ]),
    D('c-read', 'Taiwan readings', 'tone', 'Words whose standard reading in Taiwan differs from the mainland one.', [
      '垃圾|lè sè|garbage', '星期|xīng qí|week', '企業|qì yè|business, enterprise', '研究|yán jiù|research',
      '危險|wéi xiǎn|dangerous', '法國|fà guó|France', '微笑|wéi xiào|smile', '俄國|è guó|Russia',
      '液體|yì tǐ|liquid', '品質|pǐn zhí|quality', '擁抱|yǒng bào|to hug', '我和你|wǒ hàn nǐ|you and I',
    ]),
  ]),

  U('initials', 'Consonants', 'The opening sounds English does not have, drilled as contrasts.', [
    D('i-asp', 'Puff or no puff', 'initial', 'Each pair differs only in the puff of air.', [
      '爸|bà|dad', '怕|pà|to fear', '大|dà|big', '踏|tà|to step on', '哥|gē|older brother', '科|kē|branch of study',
      '狗|gǒu|dog', '口|kǒu|mouth', '雞|jī|chicken', '七|qī|seven', '豬|zhū|pig', '出|chū|to go out', '在|zài|at', '菜|cài|dish, vegetable',
    ], ['b', 'p', 'd', 't', 'g', 'k', 'j', 'q', 'zh', 'ch', 'z', 'c']),
    D('i-jqx', 'j, q, x', 'initial', 'Tongue tip down, lips smiling.', [
      '家|jiā|home', '九|jiǔ|nine', '見|jiàn|to see', '錢|qián|money', '請|qǐng|please', '去|qù|to go',
      '西|xī|west', '小|xiǎo|small', '學|xué|to study', '下|xià|down, below', '新|xīn|new', '謝謝|xiè xie|thank you',
    ], ['j', 'q', 'x']),
    D('i-zh', 'zh, ch, sh, r', 'initial', 'Tongue tip curled up lightly.', [
      '中|zhōng|middle', '這|zhè|this', '知道|zhī dào|to know', '吃|chī|to eat', '茶|chá|tea', '車|chē|car',
      '是|shì|to be', '書|shū|book', '山|shān|mountain', '日|rì|day, sun', '熱|rè|hot', '人|rén|person', '肉|ròu|meat',
    ], ['zh', 'ch', 'sh', 'r']),
    D('i-z', 'z, c, s', 'initial', 'Tongue tip flat behind the teeth.', [
      '字|zì|written character', '早|zǎo|early', '走|zǒu|to walk', '次|cì|time, occasion', '菜|cài|dish, vegetable', '錯|cuò|wrong',
      '四|sì|four', '三|sān|three', '送|sòng|to give, to send',
    ], ['z', 'c', 's']),
    D('i-zhz', 'Curled or flat: zh ch sh against z c s', 'initial', 'Minimal pairs. Only the tongue tip changes.', [
      '知|zhī|to know', '資|zī|resources', '找|zhǎo|to look for', '早|zǎo|early', '池|chí|pond', '詞|cí|word',
      '山|shān|mountain', '三|sān|three', '是|shì|to be', '四|sì|four', '師|shī|teacher, master', '絲|sī|silk',
      '少|shǎo|few', '掃|sǎo|to sweep', '商|shāng|commerce', '桑|sāng|mulberry',
    ], ['zh', 'ch', 'sh', 'z', 'c', 's']),
    D('i-xsh', 'Smiling or curled: j q x against zh ch sh', 'initial', 'Minimal pairs. Tongue tip down for j q x, up for zh ch sh.', [
      '西|xī|west', '師|shī|teacher, master', '小|xiǎo|small', '少|shǎo|few', '七|qī|seven', '吃|chī|to eat',
      '雞|jī|chicken', '知|zhī|to know', '牆|qiáng|wall', '常|cháng|often', '見|jiàn|to see', '站|zhàn|to stand',
    ], ['j', 'q', 'x', 'zh', 'ch', 'sh']),
    D('i-rl', 'r against l', 'initial', 'r never taps and never rounds the lips.', [
      '熱|rè|hot', '樂|lè|happy', '肉|ròu|meat', '漏|lòu|to leak', '入|rù|to enter', '路|lù|road', '然|rán|so, thus', '藍|lán|blue',
    ], ['r', 'l']),
    D('i-nlfh', 'n against l, f against h', 'initial', '', [
      '男|nán|male', '藍|lán|blue', '你|nǐ|you', '裡|lǐ|inside', '牛|niú|cow', '流|liú|to flow', '女|nǚ|female', '旅|lǚ|to travel',
      '飛|fēi|to fly', '黑|hēi|black', '房|fáng|house', '黃|huáng|yellow', '分|fēn|minute, to divide', '昏|hūn|dusk, faint',
      '好|hǎo|good', '喝|hē|to drink', '很|hěn|very',
    ], ['n', 'l', 'f', 'h']),
  ]),

  U('finals', 'Vowels and endings', 'The vowel sounds and endings that trip up English speakers.', [
    D('f-yu', 'ü against u', 'final', 'Same lips, different tongue. ü keeps the tongue forward.', [
      '女|nǚ|female', '努|nǔ|to strive', '綠|lǜ|green', '路|lù|road', '魚|yú|fish', '無|wú|none, without',
      '雨|yǔ|rain', '五|wǔ|five', '需|xū|to need', '書|shū|book', '句|jù|sentence', '住|zhù|to live (somewhere)',
    ], ['ü', 'u']),
    D('f-yu2', 'The hidden ü after j, q, x, y', 'final', 'Written u, said ü.', [
      '去|qù|to go', '學|xué|to study', '元|yuán|dollar', '雲|yún|cloud', '選|xuǎn|to choose', '軍|jūn|army', '月|yuè|moon, month', '全|quán|whole, all',
    ], ['ü', 'üe', 'üan', 'ün']),
    D('f-nng', '-n against -ng', 'final', 'Tongue tip up for -n, back of the tongue up for -ng.', [
      '飯|fàn|cooked rice, meal', '放|fàng|to put', '山|shān|mountain', '商|shāng|commerce', '半|bàn|half', '棒|bàng|great, stick',
      '分|fēn|minute, to divide', '風|fēng|wind', '真|zhēn|real', '蒸|zhēng|to steam', '人|rén|person', '仍|réng|still',
      '心|xīn|heart', '星|xīng|star', '金|jīn|gold', '京|jīng|capital city', '民|mín|the people', '名|míng|name', '信|xìn|letter', '姓|xìng|surname',
    ], ['an', 'ang', 'en', 'eng', 'in', 'ing']),
    D('f-e', 'e, er and uo', 'final', 'None of these is an English vowel.', [
      '餓|è|hungry', '喝|hē|to drink', '車|chē|car', '樂|lè|happy', '二|èr|two', '兒子|ér zi|son', '耳朵|ěr duo|ear',
      '我|wǒ|I, me', '多|duō|many', '說|shuō|to say',
    ], ['e', 'er', 'uo']),
    D('f-buzz', 'The buzzing i: zi ci si, zhi chi shi ri', 'final', 'Here i is not "ee". Keep the tongue where the consonant put it.', [
      '字|zì|written character', '次|cì|time, occasion', '四|sì|four', '紙|zhǐ|paper', '吃|chī|to eat', '十|shí|ten', '日|rì|day, sun',
      '自己|zì jǐ|oneself', '老師|lǎo shī|teacher',
    ], ['i(z)', 'i(zh)', 'i']),
    D('f-trap', 'Spellings that hide a sound: iu, ui, un, ian', 'final', 'Pinyin drops a vowel in these spellings. Say it anyway.', [
      '六|liù|six', '酒|jiǔ|alcohol', '對|duì|correct', '水|shuǐ|water', '會|huì|can, will', '春|chūn|spring', '問|wèn|to ask',
      '天|tiān|sky, day', '錢|qián|money', '見|jiàn|to see', '遠|yuǎn|far',
    ], ['iu', 'ui', 'un', 'ian', 'üan']),
    D('f-glide', 'ou against uo, ai against ei', 'final', 'Which way does the vowel move?', [
      '都|dōu|all', '多|duō|many', '狗|gǒu|dog', '果|guǒ|fruit', '樓|lóu|building, floor', '羅|luó|net',
      '買|mǎi|to buy', '美|měi|beautiful', '來|lái|to come', '雷|léi|thunder',
    ], ['ou', 'uo', 'ai', 'ei']),
  ]),

  U('speech', 'Words and sentences', 'Everything together, at speaking speed.', [
    D('s-phr', 'Everyday phrases', 'all', '', [
      '你好嗎|nǐ hǎo ma|How are you?', '謝謝你|xiè xie nǐ|Thank you', '不好意思|bù hǎo yì si|Excuse me, sorry',
      '對不起|duì bù qǐ|I am sorry', '沒關係|méi guān xi|It is fine', '請問|qǐng wèn|May I ask',
      '多少錢|duō shǎo qián|How much is it?', '我不知道|wǒ bù zhī dào|I do not know', '再說一次|zài shuō yí cì|Say it once more',
      '好久不見|hǎo jiǔ bú jiàn|Long time no see', '明天見|míng tiān jiàn|See you tomorrow',
    ]),
    D('s-sen', 'Sentences', 'all', '', [
      '我是美國人|wǒ shì měi guó rén|I am American', '我在學中文|wǒ zài xué zhōng wén|I am learning Chinese',
      '我住在台北|wǒ zhù zài tái běi|I live in Taipei', '你今天忙不忙|nǐ jīn tiān máng bù máng|Are you busy today?',
      '這個多少錢|zhè ge duō shǎo qián|How much is this one?', '我想喝珍珠奶茶|wǒ xiǎng hē zhēn zhū nǎi chá|I would like a bubble tea',
      '請你說慢一點|qǐng nǐ shuō màn yì diǎn|Please speak a little slower', '捷運站在哪裡|jié yùn zhàn zài nǎ lǐ|Where is the MRT station?',
      '我聽不懂|wǒ tīng bù dǒng|I do not understand',
    ]),
    D('s-tw', 'Tongue twisters', 'all', 'Slow and exact first. Speed comes later.', [
      '四是四|sì shì sì|Four is four', '十是十|shí shì shí|Ten is ten', '十四是十四|shí sì shì shí sì|Fourteen is fourteen',
      '四十是四十|sì shí shì sì shí|Forty is forty', '吃葡萄不吐葡萄皮|chī pú táo bù tǔ pú táo pí|Eat grapes without spitting out the skins',
      '媽媽騎馬|mā ma qí mǎ|Mom rides a horse', '馬慢，媽媽罵馬|mǎ màn mā ma mà mǎ|The horse is slow, so mom scolds the horse',
    ]),
  ]),
];
