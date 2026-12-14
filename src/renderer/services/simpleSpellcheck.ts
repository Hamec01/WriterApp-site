// === src/renderer/services/simpleSpellcheck.ts ===

// Простая оффлайн проверка орфографии на основе словарей
export interface SpellError {
  word: string;
  position: number;
  length: number;
  suggestions: string[];
}

// Общие ошибки русского языка
const COMMON_RUSSIAN_ERRORS: Record<string, string[]> = {
  'чясто': ['часто'],
  'кросивый': ['красивый'],
  'йолка': ['ёлка', 'елка'],
  'рукой': ['рукою'],
  'ч то': ['что'],
  'ч то-то': ['что-то'],
  'в месте': ['вместе'],
  'не много': ['немного'],
  'по этому': ['поэтому'],
  'так же': ['также'],
  'во обще': ['вообще'],
  'с начала': ['сначала'],
  'на конец': ['наконец'],
  'по скольку': ['поскольку'],
  'в течении': ['в течение'],
  'в течение дня': ['в течение дня'],
  'придти': ['прийти'],
  'идёшь': ['идёшь'],
  'ложить': ['класть'],
  'покласть': ['положить'],
  'ихний': ['их'],
  'евоный': ['его'],
  'не чего': ['нечего'],
  'нечего': ['нечего'],
  'вы растите': ['вы растёте'],
  'вырости': ['вырасти'],
  'день рождение': ['день рождения'],
  'компьютор': ['компьютер'],
  'интернэт': ['интернет'],
  'бизнесс': ['бизнес'],
  'аккаунт': ['аккаунт', 'учётная запись'],
  'регестрация': ['регистрация'],
  'авторизация': ['авторизация'],
  'калидор': ['коридор'],
  'лестница': ['лестница'],
  'симетрия': ['симметрия'],
  'коллега': ['коллега'],
  'професия': ['профессия'],
  'адрес': ['адрес'],
  'телефон': ['телефон'],
  'правельно': ['правильно'],
  'неправельно': ['неправильно'],
  'хачу': ['хочу'],
  'ошибкми': ['ошибками'],
  'нправильный': ['неправильный']
};

// Общие ошибки английского языка
const COMMON_ENGLISH_ERRORS: Record<string, string[]> = {
  'recieve': ['receive'],
  'seperate': ['separate'],
  'definately': ['definitely'],
  'occured': ['occurred'],
  'begining': ['beginning'],
  'accomodate': ['accommodate'],
  'wich': ['which'],
  'untill': ['until'],
  'sucessful': ['successful'],
  'neccessary': ['necessary'],
  'beleive': ['believe'],
  'achive': ['achieve'],
  'independant': ['independent'],
  'existance': ['existence'],
  'appearence': ['appearance'],
  'buisness': ['business'],
  'managment': ['management'],
  'enviroment': ['environment'],
  'temperture': ['temperature'],
  'surprize': ['surprise'],
  'suprise': ['surprise'],
  'goverment': ['government'],
  'committe': ['committee'],
  'acidental': ['accidental'],
  'occassion': ['occasion'],
  'priviledge': ['privilege'],
  'consciense': ['conscience'],
  'concious': ['conscious'],
  'embarass': ['embarrass'],
  'harass': ['harass'],
  'millenium': ['millennium'],
  'publically': ['publicly'],
  'arguement': ['argument'],
  'judgement': ['judgment'],
  'knowlege': ['knowledge'],
  'truely': ['truly'],
  'wrng': ['wrong'],
  'mistaks': ['mistakes']
};

export function checkSpelling(text: string, language: 'ru' | 'en' = 'ru'): SpellError[] {
  const errors: SpellError[] = [];
  const errorDict = language === 'ru' ? COMMON_RUSSIAN_ERRORS : COMMON_ENGLISH_ERRORS;
  
  // Убираем избыточные логи для производительности
  // console.log('[SimpleSpellcheck] Checking text:', text.substring(0, 100));
  console.log('[SimpleSpellcheck] Language:', language, 'Dictionary size:', Object.keys(errorDict).length);
  
  // Разбиваем текст на слова с сохранением позиций
  // Регулярное выражение для кириллицы, латиницы и апострофов
  const wordRegex = /[a-zA-Zа-яё']+/g;
  let match;
  
  while ((match = wordRegex.exec(text)) !== null) {
    const word = match[0].toLowerCase();
    const position = match.index;
    
    // Пропускаем очень короткие слова (менее 4 символов) и числа
    if (word.length < 4 || /^\d+$/.test(word)) {
      continue;
    }
    
    // console.log('[SimpleSpellcheck] Checking word:', word); // Убираем для производительности
    
    // Проверяем только против словаря известных ошибок
    if (errorDict[word]) {
      console.log('[SimpleSpellcheck] Found error:', word, '→', errorDict[word]);
      errors.push({
        word: match[0],
        position,
        length: word.length,
        suggestions: errorDict[word]
      });
    }
  }
  
  console.log('[SimpleSpellcheck] Total errors found:', errors.length);
  return errors;
}

// Быстрая проверка типичных грамматических конструкций русского языка
export function checkRussianGrammar(text: string): SpellError[] {
  const errors: SpellError[] = [];
  
  const grammarPatterns = [
    {
      pattern: /\b(о|об|обо)\s+(что|кто)\b/gi,
      message: 'Предлог "о" не сочетается с "что". Используйте "о том, что"',
      suggestions: ['о том, что', 'о том, кто']
    },
    {
      pattern: /\b(со|из-за)\s+(что)\b/gi,
      message: 'Неправильное употребление предлога. Используйте "из-за того, что"',
      suggestions: ['из-за того, что']
    },
    {
      pattern: /\b(ложить)\b/gi,
      message: 'Глагол "ложить" употребляется только с приставками. Используйте "класть"',
      suggestions: ['класть', 'положить', 'выложить', 'уложить']
    },
    {
      pattern: /\b(в)\s+(течении)\b/gi,
      message: 'В значении времени пишется "в течение"',
      suggestions: ['в течение']
    },
    {
      pattern: /\b(займ[её]м)\b/gi,
      message: 'Правильно: "займём" (от "занять")',
      suggestions: ['займём']
    }
  ];
  
  grammarPatterns.forEach(({ pattern, message, suggestions }) => {
    let match;
    pattern.lastIndex = 0; // Reset regex
    
    while ((match = pattern.exec(text)) !== null) {
      errors.push({
        word: match[0],
        position: match.index,
        length: match[0].length,
        suggestions
      });
    }
  });
  
  return errors;
}

export function combineSpellAndGrammar(text: string, language: 'ru' | 'en' = 'ru'): SpellError[] {
  const spellErrors = checkSpelling(text, language);
  const grammarErrors = language === 'ru' ? checkRussianGrammar(text) : [];
  
  // Объединяем и убираем дубликаты по позиции
  const allErrors = [...spellErrors, ...grammarErrors];
  const uniqueErrors = allErrors.filter((error, index, array) => 
    array.findIndex(e => e.position === error.position) === index
  );
  
  return uniqueErrors.sort((a, b) => a.position - b.position);
}