const languageCode=code=>/^zh-(Hant|TW|HK|MO)\b/i.test(code||'')?'zh-Hant':code?.split('-')[0];

export function browserTranslation({Translator,LanguageDetector}){
  let detector;
  const translators=new Map();
  const missing=new Map();
  const supported=Boolean(Translator&&LanguageDetector);
  function prepareDetector(){
    detector??=LanguageDetector.create().catch(error=>{detector=null;throw error;});
    return detector;
  }
  function preparePair(sourceLanguage,targetLanguage){
    const key=sourceLanguage+'/'+targetLanguage;
    const options={sourceLanguage,targetLanguage};
    if(!translators.has(key)){
      translators.set(key,Translator.create(options).then(instance=>{
        missing.delete(key);
        return instance;
      }).catch(error=>{translators.delete(key);throw error;}));
    }
    return translators.get(key);
  }
  return {
    supported,
    async enable(language){
      const target=languageCode(language);
      // Start create() calls during the click so downloads retain user activation.
      const pairs=[...missing.values()].filter(([,to])=>to===target);
      if(!pairs.length)pairs.push([target==='en'?'zh':'en',target]);
      const results=await Promise.allSettled([prepareDetector(),...pairs.map(pair=>preparePair(...pair))]);
      return results.every(result=>result.status==='fulfilled');
    },
    async translate(text,language){
      const target=languageCode(language);
      if(!detector&&await LanguageDetector.availability()!=='available')return {state:'download'};
      const model=await prepareDetector();
      const [guess]=await model.detect(text);
      const source=languageCode(guess?.detectedLanguage);
      if(!source||source==='und')return {state:'unavailable'};
      if(source===target)return {state:'ready'};
      const pair=[source,target];
      const key=pair.join('/');
      if(!translators.has(key)){
        const availability=await Translator.availability({sourceLanguage:source,targetLanguage:target});
        if(availability==='unavailable')return {state:'unavailable'};
        if(availability!=='available'){
          missing.set(key,pair);
          return {state:'download'};
        }
      }
      const instance=await preparePair(...pair);
      const translation=await instance.translate(text);
      return {state:'ready',translation:translation.trim()===text.trim()?null:translation};
    },
  };
}
