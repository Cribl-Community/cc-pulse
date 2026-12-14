import{a as e,r as t,t as n}from"./factory-CagAF5Eo.js";import{I as r,K as i,R as a,T as o,_ as s,dt as c,ft as l,ht as u,ot as d,t as f,tt as p,ut as m}from"./jsx-runtime-BmZ1Pe2X.js";var h=e(t(),1),g=n(`Copy`,(0,h.forwardRef)((e,t)=>h.createElement(`svg`,{xmlns:`http://www.w3.org/2000/svg`,width:`1em`,height:`1em`,fill:`none`,viewBox:`0 0 20 20`,ref:t,...e},h.createElement(`path`,{fill:`currentColor`,d:`M16.364 1H5.704a.16.16 0 0 0-.159.16v1.126c0 .088.072.16.16.16h9.863v13.822c0 .088.072.16.16.16h1.113a.16.16 0 0 0 .159-.16V1.643A.64.64 0 0 0 16.364 1m-2.546 2.571H3.636A.64.64 0 0 0 3 4.214v10.662c0 .17.068.333.187.454l3.446 3.481a.7.7 0 0 0 .147.11v.039h.084q.105.04.219.04h6.735a.64.64 0 0 0 .636-.643V4.214a.64.64 0 0 0-.636-.643m-7.04 13.344-1.712-1.732h1.712zm6.245.639H8.05V14.7a.8.8 0 0 0-.795-.804H4.432v-8.88h8.59z`})))),_=e(u(),1),v=[{key:`getting-started`,title:`Getting started`,pages:[{slug:`index`,title:`Pulse documentation`,file:`README.md`},{slug:`install`,title:`Install Pulse`,file:`install.md`},{slug:`first-run`,title:`First run`,file:`first-run.md`}]},{key:`using-pulse`,title:`Using Pulse`,pages:[{slug:`screens`,title:`The screens`,file:`screens.md`},{slug:`policies`,title:`Policies`,file:`policies.md`},{slug:`thresholds`,title:`Thresholds`,file:`thresholds.md`},{slug:`ask-pulse`,title:`Ask Pulse`,file:`ask-pulse.md`}]},{key:`alerts`,title:`Alerts`,pages:[{slug:`channels`,title:`Notification channels`,file:`channels.md`},{slug:`routing`,title:`Alert routing`,file:`routing.md`},{slug:`alert-payload`,title:`Alert payload`,file:`alert-payload.md`}]},{key:`how-pulse-works`,title:`How Pulse works`,pages:[{slug:`architecture`,title:`Architecture`,file:`architecture.md`},{slug:`stream-pack`,title:`The Stream pack`,file:`stream-pack.md`},{slug:`sender-names`,title:`Sender names`,file:`sender-names.md`},{slug:`search-chain`,title:`Search chain`,file:`search-chain.md`},{slug:`incidents`,title:`Incident lifecycle`,file:`incidents.md`}]},{key:`administration`,title:`Administration`,pages:[{slug:`deploy`,title:`What Deploy writes`,file:`deploy.md`},{slug:`upgrading`,title:`Upgrading`,file:`upgrading.md`},{slug:`permissions`,title:`Permissions`,file:`permissions.md`},{slug:`data-storage`,title:`Data and storage`,file:`data-storage.md`}]},{key:`troubleshooting`,title:`Troubleshooting`,pages:[{slug:`health-check`,title:`Health check`,file:`health-check.md`},{slug:`health-and-runs`,title:`Health and Search runs`,file:`health-and-runs.md`},{slug:`diagnostics`,title:`Diagnostics bundle`,file:`diagnostics.md`},{slug:`common-problems`,title:`Common problems`,file:`common-problems.md`}]},{key:`reference`,title:`Reference`,pages:[{slug:`glossary`,title:`Glossary`,file:`glossary.md`},{slug:`saved-searches`,title:`Saved searches`,file:`saved-searches.md`},{slug:`pack-variables`,title:`Pack variables`,file:`pack-variables.md`}]}];function y(){return v.flatMap(e=>e.pages)}function ee(e){return y().find(t=>t.slug===e)}function te(){return{async:!1,breaks:!1,extensions:null,gfm:!0,hooks:null,pedantic:!1,renderer:null,silent:!1,tokenizer:null,walkTokens:null}}var b=te();function ne(e){b=e}var x={exec:()=>null};function S(e){let t=[];return n=>{let r=Math.max(0,Math.min(3,n-1)),i=t[r];return i||(i=e(r),t[r]=i),i}}function C(e,t=``){let n=typeof e==`string`?e:e.source,r={replace:(e,t)=>{let i=typeof t==`string`?t:t.source;return i=i.replace(w.caret,`$1`),n=n.replace(e,i),r},getRegex:()=>new RegExp(n,t)};return r}var re=((e=``)=>{try{return!!RegExp(`(?<=1)(?<!1)`+e)}catch{return!1}})(),ie=`^ *([^\\n ].*)\\n {0,3}((?:\\| *)?:?-+:? *(?:\\| *:?-+:? *)*(?:\\| *)?)`,w={codeRemoveIndent:/^(?: {0,3}\t| {1,4})/gm,listInterruptsParagraph:/^ {0,3}(?:[*+-]|0{0,8}1[.)])[ \t]+[^ \t\n]/,outputLinkReplace:/\\([\[\]])/g,indentCodeCompensation:/^( {1,3})(?:`{3}|~{3})/,beginningSpace:/^[ \t]{1,3}/,endingHash:/#$/,startingSpaceChar:/^ /,endingSpaceChar:/ $/,endingSpaceTabChar:/[ \t]$/,nonSpaceChar:/[^ ]/,newLineCharGlobal:/\n/g,tabCharGlobal:/\t/g,leadingSpaceTab:/^[ \t]+/,multipleSpaceGlobal:/\s+/g,multipleSpaceTabGlobal:/[ \t\r\n]+/g,blankLine:/^[ \t]*$/,doubleBlankLine:/\n[ \t]*\n[ \t]*$/,textIndentedContinuation:/^(?:\n(?: {4}| {0,3}\t)[ \t]*[^ \t\n][^\n]*)+/,blockquoteStart:/^ {0,3}>/,blockquoteSetextReplace:/\n {0,3}((?:=+|-+)[ \t]*)(?=\n|$)/g,blockquoteSetextReplace2:/^ {0,3}>[ \t]?/gm,blockquoteMarkerWhitespace:/^( {0,3}>)(\t[ \t]*)/gm,blockquoteFenceOpen:/^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/,blockquoteFenceClose:/^ {0,3}(`{3,}|~{3,})[ \t]*$/,blockquoteListItemStart:/^ {0,3}(?:[*+-]|\d{1,9}[.)])(?:[ \t]|$)/,nestedBlockMarker:/^ {0,3}(?:(?:[*+-]|\d{1,9}[.)])(?: |$)|> ?)/,listReplaceNesting:/^ {1,4}(?=( {4})*[^ ])/g,listIsTask:/^\[[ xX]\][ \t]+\S/,listReplaceTask:/^\[[ xX]\][ \t]+/,listTaskCheckbox:/\[[ xX]\]/,anyLine:/\n.*\n/,hrefBrackets:/^<(.*)>$/,tableHeader:RegExp(ie+`(?:\\n|$)`),tableDelimiter:/[:|]/,tableAlignChars:/^\||\| *$/g,tableRowBlankLine:/\n[ \t]*$/,tableAlignRight:/^ *-+: *$/,tableAlignCenter:/^ *:-+: *$/,tableAlignLeft:/^ *:-+ *$/,startATag:/^<a /i,endATag:/^<\/a>/i,startPreScriptTag:/^<(pre|code|kbd|script)(\s|>)/i,endPreScriptTag:/^<\/(pre|code|kbd|script)(\s|>)/i,startAngleBracket:/^</,endAngleBracket:/>$/,pedanticHrefTitle:/^([^'"]*[^\s])\s+(['"])(.*)\2/,unicodeAlphaNumeric:/[\p{L}\p{N}]/u,numericCharacterReference:/&#(?:(\d{1,7})|[Xx]([A-Fa-f0-9]{1,6}));/,numericCharacterReferenceOrAmpersand:/&#(?:(\d{1,7})|[Xx]([A-Fa-f0-9]{1,6}));|&(?!(#\d{1,7}|#[Xx][a-fA-F0-9]{1,6}|\w+);)/g,escapeTest:/[&<>"']/,escapeReplace:/[&<>"']/g,escapeTestNoEncode:/[<>"']|&(?!(#\d{1,7}|#[Xx][a-fA-F0-9]{1,6}|\w+);)/,escapeReplaceNoEncode:/[<>"']|&(?!(#\d{1,7}|#[Xx][a-fA-F0-9]{1,6}|\w+);)/g,caret:/(^|[^\[])\^/g,percentDecode:/%25/g,findPipe:/\|/g,splitPipe:/ \|/,slashPipe:/\\\|/g,carriageReturn:/\r\n|\r/g,spaceLine:/^ +$/gm,notSpaceStart:/^\S*/,endingNewline:/\n$/,listItemRegex:e=>RegExp(`^( {0,3}${e})((?:[	 ][^\\n]*)?(?:\\n|$))`),nextBulletRegex:S(e=>RegExp(`^ {0,${e}}(?:[*+-]|\\d{1,9}[.)])((?:[ 	][^\\n]*)?(?:\\n|$))`)),hrRegex:S(e=>RegExp(`^ {0,${e}}((?:-[ 	]*){3,}|(?:_[ 	]*){3,}|(?:\\*[ 	]*){3,})(?:\\n+|$)`)),fencesBeginRegex:S(e=>RegExp(`^ {0,${e}}(?:\`{3,}(?=[^\`\\n]*(?:\\n|$))|~~~)`)),headingBeginRegex:S(e=>RegExp(`^ {0,${e}}#{1,6}(?:\\s|$)`)),pedanticHeadingBeginRegex:S(e=>RegExp(`^ {0,${e}}#`)),htmlBeginRegex:S(e=>RegExp(`^ {0,${e}}(?:</?(?:${D})(?:[ \\t]+|$|/?>)|<(?:(?:script|pre|style|textarea)(?:[\\s>]|$)|!--)|<\\?|<![A-Za-z]|<!\\[CDATA\\[)`,`i`)),blockquoteBeginRegex:S(e=>RegExp(`^ {0,${e}}>`)),nestedContainerMarkers:/^(?: {0,3}(?:(?:[*+-]|\d{1,9}[.)])[ \t]+|>[ \t]?))+/},ae=/^(?:[ \t]*(?:\n|$))+/,oe=/^((?: {4}| {0,3}\t)[^\n]+(?:\n(?:[ \t]*(?:\n|$))*)?)+/,se=/^ {0,3}(`{3,}(?=[^`\n]*(?:\n|$))|~{3,})([^\n]*)(?:\n|$)(?:|([\s\S]*?)(?:\n|$))(?: {0,3}(?:(?=`)\1`*|(?=~)\1~*)[ \t]*(?=\n|$)|$)/,T=/^ {0,3}((?:-[\t ]*){3,}|(?:_[ \t]*){3,}|(?:\*[ \t]*){3,})(?:\n+|$)/,ce=/^ {0,3}(#{1,6})(?=\s|$)(.*)(?:\n+|$)/,E=/ {0,3}(?:[*+-]|\d{1,9}[.)])/,D=`address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|meta|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul`,O=C(` {0,3}(?:</?(?:tag)(?:[ \\t]+|\\n|/?>)|<(?:(?:script|pre|style|textarea)(?:[\\s>]|$)|!--)|<\\?|<![A-Za-z]|<!\\[CDATA\\[)`).replace(`tag`,D).getRegex(),le=/^(?!bull |blockCode|fences|blockquote|heading|html|table)((?:.|\n(?![ \t]*\n|bull |fences|blockquote|heading|hr|html|table))+?)\n {0,3}(=+|-+)[ \t]*(?:\n+|$)/,ue=C(le).replace(/bull/g,E).replace(/blockCode/g,/(?: {4}| {0,3}\t)/).replace(/fences/g,/ {0,3}(?:`{3,}(?=[^`\n]*(?:\n|$))|~{3,})/).replace(/blockquote/g,/ {0,3}>/).replace(/heading/g,/ {0,3}#{1,6}(?:\s|$)/).replace(/hr/g,/ {0,3}(?:(?:-[\t ]*){3,}|(?:_[ \t]*){3,}|(?:\*[ \t]*){3,})(?:\n+|$)/).replace(/\|table/g,``).replace(/html/g,O).getRegex(),de=C(le).replace(/bull/g,E).replace(/blockCode/g,/(?: {4}| {0,3}\t)/).replace(/fences/g,/ {0,3}(?:`{3,}(?=[^`\n]*(?:\n|$))|~{3,})/).replace(/blockquote/g,/ {0,3}>/).replace(/heading/g,/ {0,3}#{1,6}(?:\s|$)/).replace(/hr/g,/ {0,3}(?:(?:-[\t ]*){3,}|(?:_[ \t]*){3,}|(?:\*[ \t]*){3,})(?:\n+|$)/).replace(/table/g,/ {0,3}\|?(?:[:\- ]*\|)+[\:\- ]*\n/).replace(/html/g,O).getRegex(),fe=/^([^\n]+(?:\n(?!hr|heading|lheading|blockquote|fences|list|html|table|[ \t]+\n)[^\n]+)*)/,pe=/^[^\n]+/,me=/(?!\s*\])(?:\\[\s\S]|[^\[\]\\\n]|\n(?![ \t]*\n))+/,he=C(/^ {0,3}\[(label)\]: *(?:\n[ \t]*)?([^<\s][^\s]*|<(?:\\.|[^\n<>\\])*>)(?:(?: +(?:\n[ \t]*)?| *\n[ \t]*)(title))? *(?:\n+|$)/).replace(`label`,me).replace(`title`,/(?:"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\\n]|\n(?!\n))*'|\((?:\\[\s\S]|[^()\\])*\))/).getRegex(),ge=C(/^(bull)([ \t][^\n]*?)?(?:\n|$)/).replace(/bull/g,E).getRegex(),_e=/<!--(?:-?>|[\s\S]*?(?:-->|$))/,ve=C(`^ {0,3}(?:<(script|pre|style|textarea)[\\s>][\\s\\S]*?(?:</\\1>[^\\n]*\\n*|$)|comment[^\\n]*(\\n+|$)|<\\?[\\s\\S]*?(?:\\?>[^\\n]*\\n*|$)|<![A-Z][\\s\\S]*?(?:>[^\\n]*\\n*|$)|<!\\[CDATA\\[[\\s\\S]*?(?:\\]\\]>[^\\n]*\\n*|$)|</?(tag)(?:[ \\t]+|\\n|/?>|$)[\\s\\S]*?(?:(?:\\n[ 	]*)+\\n|$)|<(?!(?:script|pre|style|textarea)(?![a-z0-9-]))([a-z][a-z0-9-]*)(?:attribute)*?[ \\t]*/?>(?=[ \\t]*(?:\\n|$))[\\s\\S]*?(?:(?:\\n[ 	]*)+\\n|$)|</[a-z][a-z0-9-]*\\s*>(?=[ \\t]*(?:\\n|$))[\\s\\S]*?(?:(?:\\n[ 	]*)+\\n|$))`,`i`).replace(`comment`,_e).replace(`tag`,D).replace(`attribute`,/[ \t]+[a-zA-Z:_][\w.:-]*(?:[ \t]*=[ \t]*"[^"\n]*"|[ \t]*=[ \t]*'[^'\n]*'|[ \t]*=[ \t]*[^\s"'=<>`]+)?/).getRegex(),ye=e=>C(fe).replace(`hr`,T).replace(`heading`,` {0,3}#{1,6}(?:\\s|$)`).replace(`|lheading`,``).replace(`|table`,``).replace(`blockquote`,` {0,3}>`).replace(`fences`," {0,3}(?:`{3,}(?=[^`\\n]*(?:\\n|$))|~~~)[^\\n]*(?:\\n|$)").replace(`list`,e).replace(`html`,O).getRegex(),be=ye(w.listInterruptsParagraph),xe=ye(/ {0,3}(?:[*+-]|\d{1,9}[.)])(?:[ \t]|\n|$)/),Se=/ {0,3}> ?(?:(?!blank)(paragraph)|[^\n]*)(?:\n|$)/,Ce={blockquote:C(/^(first)(?:next)*/).replace(`first`,C(Se).replace(`blank`,/[ \t]*(?:\n|$)| {4}/).getRegex()).replace(`next`,C(Se).replace(`blank`,/[ \t]*(?:\n|$)/).getRegex()).replace(/paragraph/g,xe).getRegex(),code:oe,def:he,fences:se,heading:ce,hr:T,html:ve,lheading:ue,list:ge,newline:ae,paragraph:be,table:x,text:pe},we=C(ie+`(?:\\n((?:(?! *\\n|hr|heading|blockquote|code|fences|list|html).*(?:\\n|$))*)\\n*|$)`).replace(`hr`,T).replace(`heading`,` {0,3}#{1,6}(?:\\s|$)`).replace(`blockquote`,` {0,3}>`).replace(`code`,`(?: {4}| {0,3}	)[^\\n]`).replace(`fences`," {0,3}(?:`{3,}(?=[^`\\n]*(?:\\n|$))|~~~)[^\\n]*(?:\\n|$)").replace(`list`,` {0,3}(?:[*+-]|0{0,8}1[.)])[ \\t]`).replace(`html`,O).getRegex(),Te={...Ce,lheading:de,table:we,paragraph:C(fe).replace(`hr`,T).replace(`heading`,` {0,3}#{1,6}(?:\\s|$)`).replace(`|lheading`,``).replace(`table`,w.tableHeader).replace(`blockquote`,` {0,3}>`).replace(`fences`," {0,3}(?:`{3,}(?=[^`\\n]*(?:\\n|$))|~~~)[^\\n]*(?:\\n|$)").replace(`list`,w.listInterruptsParagraph).replace(`html`,O).getRegex()},Ee={...Ce,html:C(`^ *(?:comment(?: *\\n|\\s*$)|<(tag)[\\s\\S]+?</\\1>(?: *\\n{2,}|\\s*$)|<tag(?:"[^"]*"|'[^']*'|\\s[^'"/>\\s]*)*?/?>(?: *\\n{2,}|\\s*$))`).replace(`comment`,_e).replace(/tag/g,`(?!(?:a|em|strong|small|s|cite|q|dfn|abbr|data|time|code|var|samp|kbd|sub|sup|i|b|u|mark|ruby|rt|rp|bdi|bdo|span|br|wbr|ins|del|img)\\b)\\w+(?!:|[^\\w\\s@]*@)\\b`).getRegex(),def:/^ *\[([^\]]+)\]: *<?([^\s>]+)>?(?: +(["(][^\n]+[")]))? *(?:\n+|$)/,heading:/^(#{1,6})(.*)(?:\n+|$)/,fences:x,lheading:/^(.+?)\n {0,3}(=+|-+) *(?:\n+|$)/,paragraph:C(fe).replace(`hr`,T).replace(`heading`,` *#{1,6} *[^
]`).replace(`|table`,``).replace(`blockquote`,` {0,3}>`).replace(`|fences`,``).replace(`|list`,``).replace(`|html`,``).replace(`|tag`,``).replace(`lheading`,ue).getRegex()},De=/^\\([!"#$%&'()*+,\-./:;<=>?@\[\]\\^_`{|}~])/,Oe=/^(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/,ke=/^( {2,}|\\)\n(?!\s*$)[ \t]*/,Ae=/^(`+|[^`])(?:(?= {2,}\n)|[\s\S]*?(?:(?=[\\<!\[`*_]|\b_|$)|[^ ](?= {2,}\n)))/,k=/[\p{P}\p{S}]/u,A=/[\s\p{P}\p{S}]/u,j=/[^\s\p{P}\p{S}]/u,je=C(/^((?![*_])punctSpace)/,`u`).replace(/punctSpace/g,A).getRegex(),Me=/[\p{Pi}\p{Ps}"']/u,Ne=/(?!~)[\p{P}\p{S}]/u,Pe=/(?!~)[\s\p{P}\p{S}]/u,Fe=/(?:[^\s\p{P}\p{S}]|~)/u,Ie=C(/link|precode-code|html/,`g`).replace(`link`,/\[(?:[^\[\]`]|(?<a>`+)[^`]+\k<a>(?!`))*?\]\((?:\\[\s\S]|[^\\\(\)]|\((?:\\[\s\S]|[^\\\(\)])*\))*\)/).replace(`precode-`,re?"(?<!`)()":"(^^|[^`])").replace(`code`,/(?<b>`+)[^`]+\k<b>(?!`)/).replace(`html`,/<(?! )[^<>]*?>/).getRegex(),Le=/^(?:\*+(?:((?!\*)punct)|([^\s*]))?)|^_+(?:((?!_)punct)|([^\s_]))?/,Re=C(Le,`u`).replace(/punct/g,k).getRegex(),ze=C(Le,`u`).replace(/punct/g,Ne).getRegex(),Be=C(/^(?:\*+(?:((?!\*)(?!openQuote)punct)|([^\s*]))?)|^_+(?:((?!_)(?!openQuote)punct)|([^\s_]))?/,`u`).replace(/openQuote/g,Me).replace(/punct/g,k).getRegex(),Ve=`^[^_*]*?__[^_*]*?\\*[^_*]*?(?=__)|[^*]+(?=[^*])|(?!\\*)punct(\\*+)(?=[\\s]|$)|notPunctSpace(\\*+)(?!\\*)(?=punctSpace|$)|(?!\\*)punctSpace(\\*+)(?=notPunctSpace)|[\\s](\\*+)(?!\\*)(?=punct)|(?!\\*)punct(\\*+)(?!\\*)(?=punct)|notPunctSpace(\\*+)(?=notPunctSpace)`,He=C(Ve,`gu`).replace(/notPunctSpace/g,j).replace(/punctSpace/g,A).replace(/punct/g,k).getRegex(),Ue=C(Ve,`gu`).replace(/notPunctSpace/g,Fe).replace(/punctSpace/g,Pe).replace(/punct/g,Ne).getRegex(),We=C(`^[^_*]*?__[^_*]*?\\*[^_*]*?(?=__)|[^*]+(?=[^*])|(?!\\*)punct(\\*+)(?=[\\s]|$)|notPunctSpace(\\*+)(?!\\*)(?=punctSpace|$)|(?!\\*)[\\s](\\*+)(?=notPunctSpace)|[\\s](\\*+)(?!\\*)(?=punct)|(?!\\*)punct(\\*+)(?!\\*)(?=punct)|(?:(?!\\*)punct|notPunctSpace)(\\*+)(?!\\*)(?=notPunctSpace)`,`gu`).replace(/notPunctSpace/g,j).replace(/punctSpace/g,A).replace(/punct/g,k).getRegex(),Ge=C(`^[^_*]*?\\*\\*[^_*]*?_[^_*]*?(?=\\*\\*)|[^_]+(?=[^_])|(?!_)punct(_+)(?=[\\s]|$)|notPunctSpace(_+)(?!_)(?=punctSpace|$)|(?!_)punctSpace(_+)(?=notPunctSpace)|[\\s](_+)(?!_)(?=punct)|(?!_)punct(_+)(?!_)(?=punct)`,`gu`).replace(/notPunctSpace/g,j).replace(/punctSpace/g,A).replace(/punct/g,k).getRegex(),Ke=C(`^[^_*]*?\\*\\*[^_*]*?_[^_*]*?(?=\\*\\*)|[^_]+(?=[^_])|(?!_)punct(_+)(?=[\\s]|$)|notPunctSpace(_+)(?!_)(?=punctSpace|$)|(?!_)[\\s](_+)(?=notPunctSpace)|[\\s](_+)(?!_)(?=punct)|(?!_)punct(_+)(?!_)(?=punct)|(?:(?!_)punct|notPunctSpace)(_+)(?!_)(?=notPunctSpace)`,`gu`).replace(/notPunctSpace/g,j).replace(/punctSpace/g,A).replace(/punct/g,k).getRegex(),qe=C(/^~~?(?:((?!~)punct)|[^\s~])/,`u`).replace(/punct/g,k).getRegex(),Je=C(`^[^~]+(?=[^~])|(?!~)punct(~~?)(?=[\\s]|$)|notPunctSpace(~~?)(?!~)(?=punctSpace|$)|(?!~)punctSpace(~~?)(?=notPunctSpace)|[\\s](~~?)(?!~)(?=punct)|(?!~)punct(~~?)(?!~)(?=punct)|notPunctSpace(~~?)(?=notPunctSpace)`,`gu`).replace(/notPunctSpace/g,j).replace(/punctSpace/g,A).replace(/punct/g,k).getRegex(),Ye=C(/\\(punct)/,`gu`).replace(/punct/g,k).getRegex(),Xe=C(/(`+)(?:[^`]|[^`][\s\S]*?[^`])\1(?!`)|`+|\\(punct)/,`gu`).replace(/punct/g,k).getRegex(),Ze=C(/^<(scheme:[^\s\x00-\x1f<>]*|email)>/).replace(`scheme`,/[a-zA-Z][a-zA-Z0-9+.-]{1,31}/).replace(`email`,/[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+(@)[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+(?![-_])/).getRegex(),Qe=C(_e).replace(`(?:-->|$)`,`-->`).getRegex(),$e=C(`^comment|^</[a-zA-Z][a-zA-Z0-9-]*\\s*>|^<[a-zA-Z][a-zA-Z0-9-]*(?:attribute)*?\\s*/?>|^<\\?[\\s\\S]*?\\?>|^<![a-zA-Z]+\\s[\\s\\S]*?>|^<!\\[CDATA\\[[\\s\\S]*?\\]\\]>`).replace(`comment`,Qe).replace(`attribute`,/\s+[a-zA-Z:_][\w.:-]*(?:\s*=\s*"[^"]*"|\s*=\s*'[^']*'|\s*=\s*[^\s"'=<>`]+)?/).getRegex(),et=/\[(?:\\[\s\S]|[^\[\]\\])*\]/,M=C(/(?:\[(?:brackets|\\[\s\S]|[^\[\]\\])*\]|\\[\s\S]|`+(?!`)[^`]*?`+(?!`)|``+(?=\])|[^\[\]\\`])*?/).replace(`brackets`,et).getRegex(),N=/\\[^ \t\n\x00-\x1f]|\\(?=[ \t\n])|[^ \t\n\x00-\x1f\\()]/,tt=C(/\((?:char)*\)/).replace(`char`,N).getRegex(),nt=C(/\((?:char|p1)*\)/).replace(`char`,N).replace(`p1`,tt).getRegex(),rt=C(/\((?:char|p2)*\)/).replace(`char`,N).replace(`p2`,nt).getRegex(),it=C(/(?!<)(?:char|p3)+/).replace(`char`,N).replace(`p3`,rt).getRegex(),at=C(/^!?\[(label)\]\([ \t\n]*(href)(?:(?:[ \t]+(?:\n[ \t]*)?|\n[ \t]*)(title))?[ \t\n]*\)/).replace(`label`,M).replace(`href`,C(/<(?:\\.|[^\n<>\\])*>|bareHref|(?=\))/).replace(`bareHref`,it).getRegex()).replace(`title`,/"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\((?:\\[\s\S]|[^)\\])*\)/).getRegex(),ot=C(/^!?\[(label)\]\[(ref)\]/).replace(`label`,M).replace(`ref`,me).getRegex(),st=C(/^!?\[(ref)\](?:\[\])?/).replace(`ref`,me).getRegex(),ct=/(?!\s*\])(?:\\[\s\S]|[^\[\]\\]){1,999}/,lt=C(/(?:[^\[\]\\`]*(?:\[(?:brackets|\\[\s\S]|[^\[\]\\])*\]|\\[\s\S]|`+(?!`)[^`]*?`+(?!`)|``+(?=\]))){0,999}?[^\[\]\\`]*?/).replace(`brackets`,et).getRegex(),ut=C(`reflink|nolink(?!\\()`,`g`).replace(`reflink`,C(/^!?\[(label)\]\[(ref)\]/).replace(`label`,lt).replace(`ref`,ct).getRegex()).replace(`nolink`,C(/^!?\[(ref)\](?:\[\])?/).replace(`ref`,ct).getRegex()).getRegex(),dt=/[hH][tT][tT][pP][sS]?|[fF][tT][pP]/,ft=C(/(?:mailto:email|xmpp:email(?:\/[A-Za-z0-9@.]+)?)/).replace(/email/g,/[A-Za-z0-9._+-]+@[a-zA-Z0-9-_]+(?:\.[a-zA-Z0-9-_]*[a-zA-Z0-9])+(?![\w-])/).getRegex(),P={_backpedal:x,anyPunctuation:Ye,anyPunctuationOutsideCode:Xe,autolink:Ze,blockSkip:Ie,br:ke,code:Oe,del:x,delLDelim:x,delRDelim:x,emStrongLDelim:Re,emStrongRDelimAst:He,emStrongRDelimUnd:Ge,escape:De,link:at,nolink:st,punctuation:je,reflink:ot,reflinkSearch:ut,tag:$e,text:Ae,url:x},pt={...P,emStrongLDelim:Be,emStrongRDelimAst:We,emStrongRDelimUnd:Ke,link:C(/^!?\[(label)\]\((.*?)\)/).replace(`label`,M).getRegex(),reflink:C(/^!?\[(label)\]\s*\[([^\]]*)\]/).replace(`label`,M).getRegex()},mt={...P,emStrongRDelimAst:Ue,emStrongLDelim:ze,delLDelim:qe,delRDelim:Je,url:C(/^emailProtocol|^((?:protocol):\/\/|www\.)(?:[a-zA-Z0-9\-]+\.?)+[^\s<]*|^email/).replace(`emailProtocol`,ft).replace(`protocol`,dt).replace(`email`,/[A-Za-z0-9._+-]+(@)[a-zA-Z0-9-_]+(?:\.[a-zA-Z0-9-_]*[a-zA-Z0-9])+(?![\w-])/).getRegex(),_backpedal:/(?:[^?!.,:;*_'"~()&]+|\([^)]*\)|&(?![a-zA-Z0-9]+;$)|[?!.,:;*_'"~)]+(?!$))+/,del:/^(~~?)(?=[^\s~])((?:\\[\s\S]|[^\\])*?(?:\\[\s\S]|[^\s~\\]))\1(?=[^~]|$)/,text:C(/^(?:[A-Za-z0-9.+-]+(?=@)|[^a-zA-Z0-9](?=emailProtocol)|(`+|~+|[^`~])(?:(?=[`~])|(?= {2,}\n)|(?=[a-zA-Z0-9.!#$%&'*+\/=?_`{\|}~-]+@)|[\s\S]*?(?:(?=[\\<!\[`*~_]|\b_|protocol:\/\/|wwwStart|$)|[^ ](?= {2,}\n)|[^a-zA-Z0-9](?=emailProtocol)|[^a-zA-Z0-9.!#$%&'*+\/=?_`{\|}~-](?=[a-zA-Z0-9.!#$%&'*+\/=?_`{\|}~-]+@))))/).replace(`protocol`,dt).replace(/emailProtocol/g,/(?:mailto|xmpp):/).replace(`wwwStart`,re?`(?<![^\\s*_~(])www\\.`:`www\\.`).getRegex()},ht={...mt,br:C(ke).replace(`{2,}`,`*`).getRegex(),text:C(mt.text).replace(`\\b_`,`\\b_| {2,}\\n`).replace(/\{2,\}/g,`*`).getRegex()},F={normal:Ce,gfm:Te,pedantic:Ee},I={normal:P,gfm:mt,breaks:ht,pedantic:pt},gt={"&":`&amp;`,"<":`&lt;`,">":`&gt;`,'"':`&quot;`,"'":`&#39;`},_t=e=>gt[e];function L(e,t){if(t){if(w.escapeTest.test(e))return e.replace(w.escapeReplace,_t)}else if(w.escapeTestNoEncode.test(e))return e.replace(w.escapeReplaceNoEncode,_t);return e}function vt(e){return w.numericCharacterReference.test(e)?e.replace(w.numericCharacterReferenceOrAmpersand,(e,t,n)=>{if(t===void 0&&n===void 0)return`&amp;`;let r=t===void 0?Number.parseInt(n,16):Number.parseInt(t,10);return r===0||r>1114111||r>=55296&&r<=57343?`�`:r===38?`&amp;`:String.fromCodePoint(r)}):e}function yt(e){try{e=encodeURI(e).replace(w.percentDecode,`%`)}catch{return null}return e}function bt(e,t){let n=e.replace(w.findPipe,(e,t,n)=>{let r=!1,i=t;for(;--i>=0&&n[i]===`\\`;)r=!r;return r?`|`:` |`}).split(w.splitPipe),r=0;if(n[0].trim()||n.shift(),n.length>0&&!n.at(-1)?.trim()&&n.pop(),t){if(n.length>t)n.splice(t);else for(;n.length<t;)n.push(``)}for(;r<n.length;r++)n[r]=n[r].trim().replace(w.slashPipe,`|`);return n}function R(e,t,n){let r=e.length;if(r===0)return``;let i=0;for(;i<r;){let a=e.charAt(r-i-1);if(a===t&&!n)i++;else if(a!==t&&n)i++;else break}return e.slice(0,r-i)}function xt(e){let t=e.split(`
`),n=t.length-1;for(;n>=0&&w.blankLine.test(t[n]);)n--;return t.length-n<=2?e:t.slice(0,n+1).join(`
`)}function z(e,t=!1){let n=t?w.multipleSpaceGlobal:w.multipleSpaceTabGlobal;return e.trim().replace(n,` `).toLowerCase().toUpperCase().toLowerCase()}function St(e,t){if(e.indexOf(t[0])===-1&&e.indexOf(t[1])===-1)return-1;let n=0;for(let r=0;r<e.length;r++)if(e[r]===`\\`)r++;else if(e[r]===t[0])n++;else if(e[r]===t[1]&&(n--,n<0))return r;return n>0?-2:-1}var B=new WeakMap;function V(e){let t={"*":-1,_:-1},n=-1,r=e.length;for(let i=0;i<r;i++){let a=e[i];if(a!==`*`&&a!==`_`&&a!==`~`)continue;let o=i===0?`
`:e[i-1],s=i+1;for(;s<r&&e[s]===a;)s++;o!==` `&&o!==`	`&&o!==`
`&&o!==`\r`&&o!==`\f`&&(a===`~`?n=i:t[a]=i),i=s-1}return{maskedSrc:e,lastPossibleEmStrongCloserIndex:t,lastPossibleDelCloserIndex:n}}function Ct(e,t){let n=V(t),r=B.get(e);r?r.push(n):B.set(e,[n])}function wt(e){let t=B.get(e);t&&(t.pop(),t.length===0&&B.delete(e))}function Tt(e,t,n){let r=B.get(e)?.at(-1);return r&&r.maskedSrc===t?r.lastPossibleEmStrongCloserIndex[n]:V(t).lastPossibleEmStrongCloserIndex[n]}function Et(e,t){let n=B.get(e)?.at(-1);return n&&n.maskedSrc===t?n.lastPossibleDelCloserIndex:V(t).lastPossibleDelCloserIndex}function H(e,t=0){let n=t,r=``;for(let t of e)if(t===`	`){let e=4-n%4;r+=` `.repeat(e),n+=e}else r+=t,n++;return r}function Dt(e){let t,n=!1;return e.map(e=>{if(n)return e;let{depth:r,expanded:i,keptIndent:a,content:o}=Ot(e,t?.depth??1/0);if(t?.depth!==r&&(t=void 0),t){let e=w.blockquoteFenceClose.exec(o)?.[1];return!e||e[0]!==t.marker[0]||e.length<t.marker.length?a:(t=void 0,i)}if(n=w.blockquoteListItemStart.test(o),n)return e;let s=w.blockquoteFenceOpen.exec(o)?.[1];return s&&(t={marker:s,depth:r}),i}).join(`
`)}function Ot(e,t){let n=0,r=0,i=0,a=0,o=``;for(;i<t;){let t=n,s=r;for(;e[t]===` `||e[t]===`	`;)s+=kt(e[t],s),t++;if(e[t]!==`>`||s-a>3)break;o+=` `.repeat(s-r)+`>`,i++,n=t+1,r=s+1,a=e[n]===` `||e[n]===`	`?r+1:r}if(i===0)return{depth:i,expanded:e,keptIndent:e,content:e};let s=``,c=``;for(;(e[n]===` `||e[n]===`	`)&&r<a+4;){let t=kt(e[n],r);s+=` `.repeat(t),c+=r<a&&t>1?` `.repeat(t):e[n],r+=t,n++}let l=e.slice(n);return{depth:i,expanded:o+s+l,keptIndent:o+c+l,content:` `.repeat(Math.max(0,r-a))+l}}function kt(e,t){return e===`	`?4-t%4:1}function At(e,t){let n=``;for(let r=0;r<e.length;r++){if(e[r]==="`"){let i=t.inline.code.exec(e.slice(r));if(i){n+=i[0],r+=i[0].length-1;continue}}e[r]===`\\`&&(e[r+1]===`[`||e[r+1]===`]`)?(n+=e[r+1],r++):n+=e[r]}return n}function jt(e,t,n,r,i){let a=t.href,o=t.title||null,s=At(e[1],i),c=e[0].charAt(0)===`!`,l=r.state.inLink,u=r.state.linkEmitted,d=r.state.inRawBlock;r.state.inLink=!0,r.state.linkEmitted=!1;let f=r.inlineTokens(s),p=r.state.linkEmitted;if(r.state.linkEmitted=u,r.state.inLink=l,!c){if(p){r.state.inRawBlock=d;return}r.state.linkEmitted=!0}return{type:c?`image`:`link`,raw:n,href:a,title:o,text:s,tokens:f}}function Mt(e,t,n,r){let i=e.match(n.other.indentCodeCompensation);if(i===null)return t;let a=i[1].length;return t.split(`
`).map(t=>{let i=t.match(n.other.beginningSpace);if(i===null)return t;let[o]=i,s=o.indexOf(`	`);if(s!==-1&&s<a){if(r)return` `.repeat(4-a)+t.slice(s+1);if(e[a]===`~`)return t}return t.slice(Math.min(o.length,a))}).join(`
`)}function Nt(e,t,n,r){if(!t.includes(`<`))return!1;for(let i=0;i<t.length;i++){if(t[i]===`\\`){i++;continue}if(t[i]==="`"){let e=r.inline.code.exec(t.slice(i));if(e){i+=e[0].length-1;continue}}if(t[i]!==`<`)continue;let a=e.slice(n+i),o=r.inline.tag.exec(a)||r.inline.autolink.exec(a);if(o){if(o[0].length>t.length-i)return!0;i+=o[0].length-1}}return!1}var U=class{options;rules;lexer;constructor(e){this.options=e||b}space(e){let t=this.rules.block.newline.exec(e);if(t&&t[0].length>0)return{type:`space`,raw:t[0]}}code(e){let t=this.rules.block.code.exec(e);if(t){let e=this.options.pedantic?t[0]:xt(t[0]);return{type:`code`,raw:e,codeBlockStyle:`indented`,text:e.replace(this.rules.other.codeRemoveIndent,``)}}}fences(e){let t=this.rules.block.fences.exec(e);if(t){let e=t[0],n=Mt(e,t[3]||``,this.rules,this.lexer.state.top&&!this.lexer.state.inBlockquote);t[3]!==void 0&&(n===``||n.endsWith(`
`))&&(n+=`
`);let r=t[2];if(r){let e=0,t=r.length;for(;e<t&&(r[e]===` `||r[e]===`	`);)e++;for(;t>e&&(r[t-1]===` `||r[t-1]===`	`);)t--;r=r.slice(e,t).replace(this.rules.inline.anyPunctuation,`$1`)}return{type:`code`,raw:e,lang:r,text:n}}}heading(e){let t=this.rules.block.heading.exec(e);if(t){let e=t[2].trim();if(this.rules.other.endingHash.test(e)){let t=R(e,`#`);(this.options.pedantic||!t||this.rules.other.endingSpaceTabChar.test(t))&&(e=t.trim())}return{type:`heading`,raw:R(t[0],`
`),depth:t[1].length,text:e,tokens:this.lexer.inline(e)}}}hr(e){let t=this.rules.block.hr.exec(e);if(t)return{type:`hr`,raw:R(t[0],`
`)}}blockquote(e){let t=this.rules.block.blockquote.exec(e);if(t){let e=R(t[0],`
`).split(`
`),n=``,r=``,i=[];for(;e.length>0;){let t=!1,a=[],o=0;for(;o<e.length;o++)if(this.rules.other.blockquoteStart.test(e[o]))a.push(e[o]),t=!0;else if(!t)a.push(e[o]);else break;e=e.slice(o);let s=a.join(`
`),c=(this.lexer.state.top&&!this.lexer.state.inBlockquote&&s.includes(`	`)?Dt(a):s).replace(this.rules.other.blockquoteMarkerWhitespace,(e,t,n)=>n.startsWith(` `)?t+` `+n.slice(1):t+H(n,t.length)).replace(this.rules.other.blockquoteSetextReplace,`
    $1`).replace(this.rules.other.blockquoteSetextReplace2,``);n=n?`${n}
${s}`:s,r=r?`${r}
${c}`:c;let l=this.lexer.state.top,u=this.lexer.state.inBlockquote,d=this.lexer.state.lastToken;if(this.lexer.state.top=!0,this.lexer.state.inBlockquote=!0,this.lexer.blockTokens(c,i,!0),this.lexer.state.top=l,this.lexer.state.inBlockquote=u,e.length===0)break;let f=i.at(-1);if(f?.type===`code`||f?.type===`heading`||f?.type===`hr`||f?.type===`html`||f?.type===`table`)break;if(f?.type===`blockquote`){let t=f,a=e.join(`
`),o=t.raw+`
`+a.replace(this.rules.other.blockquoteSetextReplace2,``);this.lexer.state.inBlockquote=!0,this.lexer.state.lastToken=i.at(-2);let s=this.blockquote(o);this.lexer.state.inBlockquote=u,this.lexer.state.lastToken=d,i[i.length-1]=s;let c=o.substring(s.raw.length).replace(/^\n/,``),l=c?c.split(`
`).length:0,p=l?e.slice(0,-l):e;if(p.length>0&&(n=`${n}
${p.join(`
`)}`),r=r.substring(0,r.length-t.text.length)+s.text,e=e.slice(p.length),e.length>0&&this.rules.other.blockquoteStart.test(e[0]))continue;break}if(f?.type===`list`){let t=f,a=t.raw+`
`+e.join(`
`);this.lexer.state.inBlockquote=!0,this.lexer.state.lastToken=i.at(-2);let o=this.list(a);this.lexer.state.top=l,this.lexer.state.inBlockquote=u,this.lexer.state.lastToken=d,i[i.length-1]=o;let s=o.raw.length>t.raw.length?a.slice(t.raw.length+1,o.raw.length).split(`
`).length:0;if(s>0){let t=e.slice(0,s).join(`
`);n=`${n}
${t}`,r=`${r}
${t}`}if(e=e.slice(s),e.length>0&&!this.rules.other.blockquoteStart.test(e[0]))break}}return{type:`blockquote`,raw:n,tokens:i,text:r}}}list(e){let t=this.rules.block.list.exec(e);if(t){if(!this.options.pedantic&&this.lexer.state.lastToken?.type===`text`&&!this.rules.other.listInterruptsParagraph.test(e))return;let n=e,r=()=>n.length-e.length,i=t[1].trim(),a=i.length>1,o={type:`list`,raw:``,ordered:a,start:a?+i.slice(0,-1):``,loose:!1,items:[]};i=a?`\\d{1,9}\\${i.slice(-1)}`:`\\${i}`,this.options.pedantic&&(i=a?i:`[*+-]`);let s=this.rules.other.listItemRegex(i),c=!1;for(;e;){let i=!1,a=``;if(!(t=s.exec(e))||this.rules.block.hr.test(e))break;let l=r();e=e.substring(t[0].length);let u=t[2].split(`
`,1)[0],d=t[1].length,f=this.options.pedantic?H(u,d):u.replace(this.rules.other.leadingSpaceTab,e=>H(e,d)),p=e.split(`
`,1)[0],m=!f.trim(),h=0;if(this.options.pedantic?(h=2,a=f.trimStart()):m?h=d+1:(h=f.search(this.rules.other.nonSpaceChar),h=h>4?1:h,a=f.slice(h),f=a,h+=d),m&&this.rules.other.blankLine.test(p)&&(e=e.substring(p.length+1),i=!0),!i){let t=this.rules.other.nextBulletRegex(h),n=this.rules.other.hrRegex(h),r=this.rules.other.fencesBeginRegex(h),i=this.options.pedantic?this.rules.other.pedanticHeadingBeginRegex(h):this.rules.other.headingBeginRegex(h),o=this.rules.other.htmlBeginRegex(h),s=this.rules.other.blockquoteBeginRegex(h),c=!1;for(;e;){let l=e.split(`
`,1)[0],u;if(p=l,this.options.pedantic?(p=p.replace(this.rules.other.listReplaceNesting,`  `),u=p):u=p.replace(this.rules.other.leadingSpaceTab,e=>H(e)),r.test(p)||i.test(p)||o.test(p)||s.test(p)||t.test(p)||n.test(p))break;if(u.search(this.rules.other.nonSpaceChar)>=h||!p.trim())a+=`
`+u.slice(h),c=!1;else{if(m)break;let e=f;if(!this.options.pedantic&&!a.includes(`
`)&&!f.includes(`	`)){let t;for(;!n.test(e)&&(t=this.rules.other.nestedBlockMarker.exec(e));)e=e.slice(t[0].length);if(!e.trim())break}if(e.replace(this.rules.other.tabCharGlobal,`    `).search(this.rules.other.nonSpaceChar)>=4||r.test(e)||i.test(e)||o.test(e)||n.test(e))break;if(!this.options.pedantic&&!c){let e=f.replace(this.rules.other.nestedContainerMarkers,``);if(this.rules.block.fences.test(e)||this.rules.block.heading.test(e)||this.rules.block.hr.test(e))break}let t=!this.options.pedantic&&/^ {0,3}(?:=+|-+) *$/.test(p)&&this.rules.block.lheading.test(`${f}
${p}`)?`    ${u.replace(/^ {0,3}/,``)}`:p,s=!this.options.pedantic&&!c&&u.startsWith(`    `)?this.rules.block.list.exec(f):null;if(s?.[2]){let e=s[1].length,n=s[2].replace(this.rules.other.leadingSpaceTab,t=>H(t,e)),r=n.search(this.rules.other.nonSpaceChar);r>0&&r<=4&&!this.rules.other.nestedBlockMarker.test(n.slice(r))&&u.search(this.rules.other.nonSpaceChar)>=e+r&&this.rules.other.listInterruptsParagraph.test(u.slice(e+r))&&(t=`    ${u}`)}a+=`
`+t,c=!0}m=!p.trim(),e=e.substring(l.length+1),f=u.slice(h)}}let g=n.slice(l,r());o.loose||(c?o.loose=!0:this.rules.other.doubleBlankLine.test(g)&&(c=!0)),o.items.push({type:`list_item`,raw:g,task:!!this.options.gfm&&this.rules.other.listIsTask.test(a),loose:!1,text:a,tokens:[]})}let l=o.items.at(-1);if(l)l.raw=l.raw.trimEnd(),l.text=l.text.trimEnd();else return;o.raw=n.slice(0,r()).trimEnd();let u=[],d=this.lexer.state.top;for(let e of o.items)if(this.lexer.state.top=!1,u.push(this.lexer.inlineQueue.length),e.tokens=this.lexer.blockTokens(e.text,[]),!o.loose){let t=e.tokens.filter(e=>e.type===`space`);o.loose=t.length>0&&t.some(e=>this.rules.other.anyLine.test(e.raw))}this.lexer.state.top=d;for(let e=0;e<o.items.length;e++){let t=o.items[e],n=t.tokens[0];if(t.task&&(n?.type===`text`||n?.type===`paragraph`)){t.text=t.text.replace(this.rules.other.listReplaceTask,``),n.raw=n.raw.replace(this.rules.other.listReplaceTask,``),n.text=n.text.replace(this.rules.other.listReplaceTask,``);let r=this.lexer.inlineQueue;for(let t=u[e];t<r.length;t++)if(r[t].tokens===n.tokens){r[t].src=r[t].src.replace(this.rules.other.listReplaceTask,``);break}let i=this.rules.other.listTaskCheckbox.exec(t.raw);if(i){let e={type:`checkbox`,raw:i[0]+` `,checked:i[0]!==`[ ]`};t.checked=e.checked,o.loose?t.tokens[0]&&[`paragraph`,`text`].includes(t.tokens[0].type)&&`tokens`in t.tokens[0]&&t.tokens[0].tokens?(t.tokens[0].raw=e.raw+t.tokens[0].raw,t.tokens[0].text=e.raw+t.tokens[0].text,t.tokens[0].tokens.unshift(e)):t.tokens.unshift({type:`paragraph`,raw:e.raw,text:e.raw,tokens:[e]}):t.tokens.unshift(e)}}else t.task&&=!1}if(o.loose)for(let e of o.items){e.loose=!0;for(let t of e.tokens)t.type===`text`&&(t.type=`paragraph`)}return o}}html(e){let t=this.rules.block.html.exec(e);if(t){if(this.lexer.state.lastToken?.type===`paragraph`&&!this.rules.other.htmlBeginRegex(4).test(e))return;let n=xt(t[0]);return{type:`html`,block:!0,raw:n,pre:t[1]===`pre`||t[1]===`script`||t[1]===`style`,text:n}}}def(e){let t=this.rules.block.def.exec(e);if(t){if(!this.rules.other.startAngleBracket.test(t[2])&&St(t[2],`()`)!==-1)return;let e=z(t[1],this.options.pedantic),n=t[2]?t[2].replace(this.rules.other.hrefBrackets,`$1`).replace(this.rules.inline.anyPunctuation,`$1`):``,r=t[3]?t[3].substring(1,t[3].length-1).replace(this.rules.inline.anyPunctuation,`$1`):t[3];return{type:`def`,tag:e,raw:R(t[0],`
`),href:n,title:r}}}table(e){let t,n;if(this.options.gfm&&!this.options.pedantic){let r=this.rules.other.tableHeader.exec(e);if(!r||!this.rules.other.tableDelimiter.test(r[2])||(t=bt(r[1]),n=r[2].replace(this.rules.other.tableAlignChars,``).split(`|`),t.length!==n.length))return}let r=this.rules.block.table.exec(e);if(!r||!this.rules.other.tableDelimiter.test(r[2]))return;t??=bt(r[1]),n??=r[2].replace(this.rules.other.tableAlignChars,``).split(`|`);let i=r[3]?.trim()?r[3].replace(this.rules.other.tableRowBlankLine,``).split(`
`):[],a={type:`table`,raw:R(r[0],`
`),header:[],align:[],rows:[]};if(t.length===n.length){for(let e of n)this.rules.other.tableAlignRight.test(e)?a.align.push(`right`):this.rules.other.tableAlignCenter.test(e)?a.align.push(`center`):this.rules.other.tableAlignLeft.test(e)?a.align.push(`left`):a.align.push(null);for(let e=0;e<t.length;e++)a.header.push({text:t[e],tokens:this.lexer.inline(t[e]),header:!0,align:a.align[e]});for(let e of i)a.rows.push(bt(e,a.header.length).map((e,t)=>({text:e,tokens:this.lexer.inline(e),header:!1,align:a.align[t]})));return a}}lheading(e){let t=this.rules.block.lheading.exec(e);if(t){let e=t[1].trim();return{type:`heading`,raw:R(t[0],`
`),depth:t[2].charAt(0)===`=`?1:2,text:e,tokens:this.lexer.inline(e)}}}paragraph(e){let t=this.rules.block.paragraph.exec(e);if(t){let e=t[1].charAt(t[1].length-1)===`
`?t[1].slice(0,-1):t[1];return{type:`paragraph`,raw:t[0],text:e,tokens:this.lexer.inline(e)}}}text(e){let t=this.rules.block.text.exec(e);if(t){let n=t[0],r=t[0],i=this.rules.other.textIndentedContinuation.exec(e.slice(n.length));return i&&(n+=i[0],r+=i[0].replace(this.rules.other.codeRemoveIndent,``)),{type:`text`,raw:n,text:r,tokens:this.lexer.inline(r)}}}escape(e){if(e.charCodeAt(0)!==92)return;let t=this.rules.inline.escape.exec(e);if(t)return{type:`escape`,raw:t[0],text:t[1]}}tag(e){if(e.charCodeAt(0)!==60)return;let t=this.rules.inline.tag.exec(e);if(t)return!this.lexer.state.inLink&&this.rules.other.startATag.test(t[0])?this.lexer.state.inLink=!0:this.lexer.state.inLink&&this.rules.other.endATag.test(t[0])&&(this.lexer.state.inLink=!1),!this.lexer.state.inRawBlock&&this.rules.other.startPreScriptTag.test(t[0])?this.lexer.state.inRawBlock=!0:this.lexer.state.inRawBlock&&this.rules.other.endPreScriptTag.test(t[0])&&(this.lexer.state.inRawBlock=!1),{type:`html`,raw:t[0],inLink:this.lexer.state.inLink,inRawBlock:this.lexer.state.inRawBlock,block:!1,text:t[0]}}link(e){if(this.lexer.state.linkParenPossible===!1)return;let t=e.charCodeAt(0);if(t!==91&&t!==33)return;let n=this.rules.inline.link.exec(e);if(n){let t=n[0].charAt(0)===`!`?2:1;if(!this.options.pedantic&&Nt(e,n[1],t,this.rules))return;let r=n[2].trim();if(!this.options.pedantic&&this.rules.other.startAngleBracket.test(r)){if(!this.rules.other.endAngleBracket.test(r))return;let e=R(r.slice(0,-1),`\\`);if((r.length-e.length)%2==0)return}else{let e=St(n[2],`()`);if(e===-2)return;if(e>-1){let t=(n[0].indexOf(`!`)===0?5:4)+n[1].length+e;n[2]=n[2].substring(0,e),n[0]=n[0].substring(0,t).trim(),n[3]=``}}let i=R(n[0].slice(0,-1),`\\`);if((n[0].length-i.length)%2==0)return;let a=n[2],o=``;if(this.options.pedantic){let e=this.rules.other.pedanticHrefTitle.exec(a);e&&(a=e[1],o=e[3])}else o=n[3]?n[3].slice(1,-1):``;return this.options.pedantic&&(a=a.trim()),this.rules.other.startAngleBracket.test(a)&&(a=this.options.pedantic&&!this.rules.other.endAngleBracket.test(r)?a.slice(1):a.slice(1,-1)),jt(n,{href:a&&a.replace(this.rules.inline.anyPunctuation,`$1`),title:o&&o.replace(this.rules.inline.anyPunctuation,`$1`)},n[0],this.lexer,this.rules)}}reflink(e,t){let n=e.charCodeAt(0);if(n!==91&&n!==33)return;let r;if((r=this.rules.inline.reflink.exec(e))||(r=this.rules.inline.nolink.exec(e))){let n=r[0].charAt(0)===`!`?2:1;if(!this.options.pedantic&&Nt(e,r[1],n,this.rules))return;let i=t[z(r[2]||r[1],this.options.pedantic)];if(!i){let e=r[0].charAt(0);return{type:`text`,raw:e,text:e}}return jt(r,i,r[0],this.lexer,this.rules)}}emStrong(e,t,n=``){let r=this.rules.inline.emStrongLDelim.exec(e);if(!r||!r[1]&&!r[2]&&!r[3]&&!r[4])return;let i=r[0][0],a=n===i,o=t.length-e.length,s=o;for(;!this.options.pedantic&&s>0&&t[s-1]===i;)s--;let c=[...t.slice(Math.max(0,s-2),s)].at(-1)??``,l=c===`*`||c===`_`||!!this.rules.inline.punctuation.exec(c);s<o&&(n=c);let u=s<o?l:n===`*`||n===`_`||!!this.rules.inline.punctuation.exec(n);if(r[4]&&n.match(this.rules.other.unicodeAlphaNumeric))return;let d=r[1]||r[3]||``;if(!d||!n||u){let n=[...r[0]].length-1,u,f,p=n,m=0,h=o-s+n,g=!this.options.pedantic&&!!c.trim()&&(!!d||i===`*`&&!l);if(i!==`*`&&i!==`_`)return;let _=i===`*`?this.rules.inline.emStrongRDelimAst:this.rules.inline.emStrongRDelimUnd,v=Tt(this,t,i),y=t.length-e.length+n;if(v<y)return;t=t.slice(-1*e.length+n);let ee=v-y;for(_.lastIndex=0;(r=_.exec(t))!==null&&!(r.index>ee);){if(u=r[1]||r[2]||r[3]||r[4]||r[5]||r[6],!u)continue;f=[...u].length;let t=f>p-n;if(r[3]||r[4]){p+=f;continue}if((r[5]||r[6]||g&&t)&&h%3&&!((h+f)%3)){if(a&&(r[5]||r[6]))break;m+=f;continue}if(p-=f,p>0)continue;f=Math.min(f,f+p+m);let i=[...r[0]][0].length,o=e.slice(0,n+r.index+i+f);if(Math.min(n,f)%2){let e=o.slice(1,-1);return{type:`em`,raw:o,text:e,tokens:this.lexer.inlineTokens(e)}}let s=o.slice(2,-2);return{type:`strong`,raw:o,text:s,tokens:this.lexer.inlineTokens(s)}}}}codespan(e){if(e.charCodeAt(0)!==96)return;let t=this.rules.inline.code.exec(e);if(t){let e=t[2].replace(this.rules.other.newLineCharGlobal,` `),n=this.rules.other.nonSpaceChar.test(e),r=this.rules.other.startingSpaceChar.test(e)&&this.rules.other.endingSpaceChar.test(e);return n&&r&&(e=e.substring(1,e.length-1)),{type:`codespan`,raw:t[0],text:e}}}br(e){let t=e.charCodeAt(0);if(t!==32&&t!==92&&t!==10)return;let n=this.rules.inline.br.exec(e);if(n)return{type:`br`,raw:n[0]}}del(e,t,n=``){if(e.charCodeAt(0)!==126)return;let r=this.rules.inline.delLDelim.exec(e);if(r&&(!r[1]||!n||this.rules.inline.punctuation.exec(n))){let n=[...r[0]].length-1,i,a,o=n,s=this.rules.inline.delRDelim,c=Et(this,t),l=t.length-e.length+n;if(c<l)return;t=t.slice(-1*e.length+n);let u=c-l;for(s.lastIndex=0;(r=s.exec(t))!==null&&!(r.index>u);){if(i=r[1]||r[2]||r[3]||r[4]||r[5]||r[6],!i||(a=[...i].length,a!==n))continue;if(r[3]||r[4]){o+=a;continue}if(o-=a,o>0)continue;a=Math.min(a,a+o);let t=[...r[0]][0].length,s=e.slice(0,n+r.index+t+a),c=s.slice(n,-n);return{type:`del`,raw:s,text:c,tokens:this.lexer.inlineTokens(c)}}}}autolink(e){if(e.charCodeAt(0)!==60)return;let t=this.rules.inline.autolink.exec(e);if(t){let e,n;return t[2]===`@`?(e=t[1],n=`mailto:`+e):(e=t[1],n=e),{type:`link`,raw:t[0],text:e,href:n,autolink:!0,tokens:[{type:`text`,raw:e,text:e}]}}}url(e){let t;if(t=this.rules.inline.url.exec(e)){let e,n;if(t[2]===`@`)e=t[0],n=`mailto:`+e;else{let r;do r=t[0],t[0]=this.rules.inline._backpedal.exec(t[0])?.[0]??``;while(r!==t[0]);e=t[0],n=t[1]===`www.`?`http://`+t[0]:t[0]}return{type:`link`,raw:t[0],text:e,href:n,autolink:!0,tokens:[{type:`text`,raw:e,text:e}]}}}inlineText(e){let t=this.rules.inline.text.exec(e);if(t){let e=this.lexer.state.inRawBlock;return{type:`text`,raw:t[0],text:e?t[0]:vt(t[0]),escaped:e}}}},W=class e{tokens;options;state;inlineQueue;tokenizer;constructor(e){this.tokens=[],this.tokens.links=Object.create(null),this.options=e||b,this.options.tokenizer=this.options.tokenizer||new U,this.tokenizer=this.options.tokenizer,this.tokenizer.options=this.options,this.tokenizer.lexer=this,this.inlineQueue=[],this.state={inLink:!1,inRawBlock:!1,linkEmitted:!1,linkParenPossible:!0,top:!0,inBlockquote:!1};let t={other:w,block:F.normal,inline:I.normal};this.options.pedantic?(t.block=F.pedantic,t.inline=I.pedantic):this.options.gfm&&(t.block=F.gfm,t.inline=this.options.breaks?I.breaks:I.gfm),this.tokenizer.rules=t}static get rules(){return{block:F,inline:I}}static lex(t,n){return new e(n).lex(t)}static lexInline(t,n){let r=new e(n);return t.includes(`\r`)&&(t=t.replace(w.carriageReturn,`
`)),r.inlineTokens(t)}lex(e){e=e.replace(w.carriageReturn,`
`),this.blockTokens(e,this.tokens);for(let e=0;e<this.inlineQueue.length;e++){let t=this.inlineQueue[e];this.state.inRawBlock=!1,this.inlineTokens(t.src,t.tokens)}return this.inlineQueue=[],this.tokens}blockTokens(e,t=[],n=!1){this.tokenizer.lexer=this;let r=this.state.lastToken;this.options.pedantic&&(e=e.replace(w.tabCharGlobal,`    `).replace(w.spaceLine,``));let i=1/0,a,o=this.options.gfm&&!this.options.pedantic&&this.tokenizer.paragraph===U.prototype.paragraph;for(;e;){if(e.length<i)i=e.length;else{this.infiniteLoopError(e.charCodeAt(0));break}this.state.lastToken=t.at(-1);let r;if(this.options.extensions?.block?.some(n=>(r=n.call({lexer:this},e,t))?(e=e.substring(r.raw.length),t.push(r),!0):!1))continue;if(r=this.tokenizer.space(e)){e=e.substring(r.raw.length);let n=t.at(-1);r.raw.length===1&&n!==void 0?n.raw+=`
`:t.push(r);continue}if(r=this.tokenizer.code(e)){e=e.substring(r.raw.length);let n=t.at(-1);n?.type===`paragraph`||n?.type===`text`?(n.raw+=(n.raw.endsWith(`
`)?``:`
`)+r.raw,n.text+=`
`+r.text,this.inlineQueue.at(-1).src=n.text):t.push(r);continue}if((r=this.tokenizer.fences(e))||(r=this.tokenizer.heading(e))||(r=this.tokenizer.hr(e))||(r=this.tokenizer.blockquote(e))||(r=this.tokenizer.list(e))||(r=this.tokenizer.html(e))){e=e.substring(r.raw.length),t.push(r);continue}if(r=this.tokenizer.def(e)){e=e.substring(r.raw.length);let n=t.at(-1);n?.type===`paragraph`||n?.type===`text`?(n.raw+=(n.raw.endsWith(`
`)?``:`
`)+r.raw,n.text+=`
`+r.raw,this.inlineQueue.at(-1).src=n.text):(this.tokens.links[r.tag]||(this.tokens.links[r.tag]={href:r.href,title:r.title}),t.push(r));continue}if((r=this.tokenizer.table(e))||(r=this.tokenizer.lheading(e))){e=e.substring(r.raw.length),t.push(r);continue}let s=e;if(this.options.extensions?.startBlock){let t=1/0,n=e.slice(1),r;this.options.extensions.startBlock.forEach(e=>{r=e.call({lexer:this},n),typeof r==`number`&&r>=0&&(t=Math.min(t,r))}),t<1/0&&t>=0&&(s=e.substring(0,t+1))}if(this.state.top&&(r=this.tokenizer.paragraph(s))){let i=t.at(-1);(n||i===a&&o)&&i?.type===`paragraph`?(i.raw+=(i.raw.endsWith(`
`)?``:`
`)+r.raw,i.text+=`
`+r.text,this.inlineQueue.pop(),this.inlineQueue.at(-1).src=i.text,a=i):(t.push(r),a=r),n=s.length!==e.length,e=e.substring(r.raw.length)}else if(r=this.tokenizer.text(e)){e=e.substring(r.raw.length);let n=t.at(-1);n?.type===`text`?(n.raw+=(n.raw.endsWith(`
`)?``:`
`)+r.raw,n.text+=`
`+r.text,this.inlineQueue.pop(),this.inlineQueue.at(-1).src=n.text):t.push(r)}else if(e){this.infiniteLoopError(e.charCodeAt(0));break}}return this.state.top=!0,this.state.lastToken=r,t}inline(e,t=[]){return this.inlineQueue.push({src:e,tokens:t}),t}linkInText(e){if(!e.includes(`[`))return!1;let t=this.tokenizer.rules.inline.link;for(let n of e.matchAll(this.tokenizer.rules.inline.blockSkip))if(t.test(n[0])&&e.charAt(n.index-1)!==`!`)return!0;for(let t of e.matchAll(this.tokenizer.rules.inline.reflinkSearch)){let e=t[0],n=e.lastIndexOf(`[`);if(e.charAt(0)!==`!`&&Object.hasOwn(this.tokens.links,z(e.slice(n+1,-1),this.options.pedantic))&&!(n>1&&this.linkInText(e.slice(1,n-1))))return!0}return!1}inlineTokens(e,t=[]){this.tokenizer.lexer=this;let n=this.state.linkParenPossible;this.state.linkParenPossible=e.includes(`)`);try{return this.#e(e,t)}finally{this.state.linkParenPossible=n}}#e(e,t){let n=e.includes(`*`)||e.includes(`_`)||e.includes(`~`),r=n||this.options.hooks?.emStrongMask||this.tokenizer.emStrong!==U.prototype.emStrong||this.tokenizer.del!==U.prototype.del?this.#r(e):e;if(!n)return this.#t(e,r,t);Ct(this.tokenizer,r);try{return this.#t(e,r,t)}finally{wt(this.tokenizer)}}#t(e,t,n){let r=!1,i=``,a=1/0;for(;e;){if(e.length<a)a=e.length;else{this.infiniteLoopError(e.charCodeAt(0));break}r||(i=``),r=!1;let o;if(this.options.extensions?.inline?.some(t=>(o=t.call({lexer:this},e,n))?(e=e.substring(o.raw.length),n.push(o),!0):!1))continue;if((o=this.tokenizer.escape(e))||(o=this.tokenizer.tag(e))||(o=this.tokenizer.link(e))){e=e.substring(o.raw.length),n.push(o);continue}if(o=this.tokenizer.reflink(e,this.tokens.links)){e=e.substring(o.raw.length);let t=n.at(-1);o.type===`text`&&t?.type===`text`?(t.raw+=o.raw,t.text+=o.text):n.push(o);continue}let s=e[0];if(s===`*`||s===`_`){let a=t.length-e.length;if(Tt(this.tokenizer,t,s)<=a){let t=1;for(;t<e.length&&e.charCodeAt(t)===s.charCodeAt(0);)t++;let a=e.substring(0,t),o=n.at(-1);o?.type===`text`&&!o.escaped?(o.raw+=a,o.text+=a):n.push({type:`text`,raw:a,text:a,escaped:!1}),e=e.substring(t),i=s,r=!0;continue}}else if(s===`~`){let a=t.length-e.length;if(Et(this.tokenizer,t)<=a){let t=1;for(;t<e.length&&e.charCodeAt(t)===126;)t++;let a=e.substring(0,t),o=n.at(-1);o?.type===`text`&&!o.escaped?(o.raw+=a,o.text+=a):n.push({type:`text`,raw:a,text:a,escaped:!1}),e=e.substring(t),i=s,r=!0;continue}}if((o=this.tokenizer.emStrong(e,t,i))||(o=this.tokenizer.codespan(e))||(o=this.tokenizer.br(e))||(o=this.tokenizer.del(e,t,i))||(o=this.tokenizer.autolink(e))||!this.state.inLink&&(o=this.tokenizer.url(e))){e=e.substring(o.raw.length),n.push(o);continue}let c=e;if(this.options.extensions?.startInline){let t=1/0,n=e.slice(1),r;this.options.extensions.startInline.forEach(e=>{r=e.call({lexer:this},n),typeof r==`number`&&r>=0&&(t=Math.min(t,r))}),t<1/0&&t>=0&&(c=e.substring(0,t+1))}if(o=this.tokenizer.inlineText(c)){e=e.substring(o.raw.length),o.raw.slice(-1)!==`_`&&(i=o.raw.slice(-1)),r=!0;let t=n.at(-1);t?.type===`text`?(t.raw+=o.raw,t.text+=o.text):n.push(o)}else if(e){this.infiniteLoopError(e.charCodeAt(0));break}}return n}#n(e){let{blockSkip:t,tag:n,autolink:r}=this.tokenizer.rules.inline,i=``,a=0,o;for(t.lastIndex=0;o=t.exec(e);){let s=o.index+(o[2]?o[2].length:0),c=o.index+o[0].length;if(e.charAt(s)===`<`){let i=e.slice(s),a=n.exec(i)||r.exec(i);if(!a){t.lastIndex=s+1;continue}c=s+a[0].length,t.lastIndex=c}i+=e.slice(a,s)+`[`+`a`.repeat(c-s-2)+`]`,a=c}return i+e.slice(a)}#r(e){let t=e;if(this.tokens.links&&e.includes(`[`)){let e=this.tokenizer.rules.inline.reflinkSearch,n=t=>{let r=t.lastIndexOf(`[`);if(!Object.hasOwn(this.tokens.links,z(t.slice(r+1,-1),this.options.pedantic)))return t;if(r>1&&t.charAt(0)!==`!`){let i=t.slice(1,r-1);if(this.linkInText(i))return`[`+i.replace(e,n)+`][`+`a`.repeat(t.length-r-2)+`]`}return`[`+`a`.repeat(t.length-2)+`]`};t=t.replace(e,n)}return t=t.replace(this.tokenizer.rules.inline.anyPunctuationOutsideCode,(e,t,n)=>n?`+`.repeat(e.length):t?t+e.slice(t.length,-t.length).replace(/`/g,`+`)+t:e),t=this.#n(t),t=this.options.hooks?.emStrongMask?.call({lexer:this},t)??t,t}infiniteLoopError(e){let t=`Infinite loop on byte: `+e;if(this.options.silent)console.error(t);else throw Error(t)}};function G(e,t=!1){let n;for(let r=0;r<e.length;r++){let i=e[r],a=i;if(i.type===`codespan`||i.type===`escape`||t&&i.type===`text`){let e=L(i.text,!0);e!==i.text&&(a={...i,text:e})}else if(i.type===`link`&&i.autolink){let e=L(i.text,!0),t=i.tokens,n=t&&(t.length===1&&t[0].type===`text`&&t[0].text===i.text?e===i.text?t:[{...t[0],text:e}]:G(t,!0));(e!==i.text||n!==t)&&(a=n===t?{...i,text:e}:{...i,text:e,tokens:n})}else if(`tokens`in i&&i.tokens){let e=G(i.tokens,t);e!==i.tokens&&(a={...i,tokens:e})}a===i?n&&n.push(i):(n||=e.slice(0,r),n.push(a))}return n||e}var K=class{options;parser;constructor(e){this.options=e||b}space(e){return``}code({text:e,lang:t,escaped:n}){let r=(t||``).trim().match(w.notSpaceStart)?.[0],i=e?e.replace(w.endingNewline,``)+`
`:``;return r?`<pre><code class="language-`+L(r)+`">`+(n?i:L(i,!0))+`</code></pre>
`:`<pre><code>`+(n?i:L(i,!0))+`</code></pre>
`}blockquote({tokens:e}){return`<blockquote>
${this.parser.parse(e)}</blockquote>
`}html({text:e}){return e}def(e){return``}heading({tokens:e,depth:t}){return`<h${t}>${this.parser.parseInline(e)}</h${t}>
`}hr(e){return`<hr>
`}list(e){let t=e.ordered,n=e.start,r=``;for(let t=0;t<e.items.length;t++){let n=e.items[t];r+=this.listitem(n)}let i=t?`ol`:`ul`,a=t&&n!==1?` start="`+n+`"`:``;return`<`+i+a+`>
`+r+`</`+i+`>
`}listitem(e){return`<li>${this.parser.parse(e.tokens)}</li>
`}checkbox({checked:e}){return`<input `+(e?`checked="" `:``)+`disabled="" type="checkbox"> `}paragraph({tokens:e}){return`<p>${this.parser.parseInline(e)}</p>
`}table(e){let t=``,n=``;for(let t=0;t<e.header.length;t++)n+=this.tablecell(e.header[t]);t+=this.tablerow({text:n});let r=``;for(let t=0;t<e.rows.length;t++){let i=e.rows[t];n=``;for(let e=0;e<i.length;e++)n+=this.tablecell(i[e]);r+=this.tablerow({text:n})}return r&&=`<tbody>${r}</tbody>`,`<table>
<thead>
`+t+`</thead>
`+r+`</table>
`}tablerow({text:e}){return`<tr>
${e}</tr>
`}tablecell(e){let t=this.parser.parseInline(e.tokens),n=e.header?`th`:`td`;return(e.align?`<${n} align="${e.align}">`:`<${n}>`)+t+`</${n}>
`}strong({tokens:e}){return`<strong>${this.parser.parseInline(e)}</strong>`}em({tokens:e}){return`<em>${this.parser.parseInline(e)}</em>`}codespan({text:e}){return`<code>${L(e,!0)}</code>`}br(e){return`<br>`}del({tokens:e}){return`<del>${this.parser.parseInline(e)}</del>`}link({href:e,title:t,text:n,tokens:r,autolink:i}){let a=i?L(n,!0):this.parser.parseInline(r),o=yt(e);if(o===null)return a;e=L(o,i);let s=`<a href="`+e+`"`;return t&&(s+=` title="`+L(t)+`"`),s+=`>`+a+`</a>`,s}image({href:e,title:t,text:n,tokens:r}){r&&(n=this.parser.parseInline(G(r),this.parser.textRenderer));let i=yt(e);if(i===null)return L(n);e=i;let a=`<img src="${L(e)}" alt="${L(n)}"`;return t&&(a+=` title="${L(t)}"`),a+=`>`,a}text(e){return`tokens`in e&&e.tokens?this.parser.parseInline(e.tokens):`escaped`in e&&e.escaped?e.text:L(e.text)}},Pt=class{parser;strong({text:e,tokens:t}){return t?this.parser.parseInline(t,this):e}em({text:e,tokens:t}){return t?this.parser.parseInline(t,this):e}codespan({text:e}){return e}del({text:e,tokens:t}){return t?this.parser.parseInline(t,this):e}html({text:e}){return e}text({text:e}){return e}link({text:e,tokens:t}){return t?this.parser.parseInline(t,this):e}image({text:e,tokens:t}){return t?this.parser.parseInline(t,this):e}br(){return`
`}checkbox({raw:e}){return e}},q=class e{options;renderer;textRenderer;constructor(e){this.options=e||b,this.options.renderer=this.options.renderer||new K,this.renderer=this.options.renderer,this.renderer.options=this.options,this.renderer.parser=this,this.textRenderer=new Pt,this.textRenderer.parser=this}static parse(t,n){return new e(n).parse(t)}static parseInline(t,n){return new e(n).parseInline(t)}parse(e){this.renderer.parser=this;let t=``;for(let n=0;n<e.length;n++){let r=e[n],i=this.options.extensions?.renderers;if(i&&Object.hasOwn(i,r.type)&&i[r.type]){let e=r,n=i[e.type].call({parser:this},e);if(n!==!1||![`space`,`hr`,`heading`,`code`,`table`,`blockquote`,`list`,`checkbox`,`html`,`def`,`paragraph`,`text`].includes(e.type)){t+=n===!1?``:n??``;continue}}let a=r;switch(a.type){case`space`:t+=this.renderer.space(a);break;case`hr`:t+=this.renderer.hr(a);break;case`heading`:t+=this.renderer.heading(a);break;case`code`:t+=this.renderer.code(a);break;case`table`:t+=this.renderer.table(a);break;case`blockquote`:t+=this.renderer.blockquote(a);break;case`list`:t+=this.renderer.list(a);break;case`checkbox`:t+=this.renderer.checkbox(a);break;case`html`:t+=this.renderer.html(a);break;case`def`:t+=this.renderer.def(a);break;case`paragraph`:t+=this.renderer.paragraph(a);break;case`text`:t+=this.renderer.text(a);break;default:{let e=`Token with "`+a.type+`" type was not found.`;if(this.options.silent)return console.error(e),``;throw Error(e)}}}return t}parseInline(e,t=this.renderer){this.renderer.parser=this;let n=``;for(let r=0;r<e.length;r++){let i=e[r],a=this.options.extensions?.renderers;if(a&&Object.hasOwn(a,i.type)&&a[i.type]){let e=a[i.type].call({parser:this},i);if(e!==!1||![`escape`,`html`,`link`,`image`,`checkbox`,`strong`,`em`,`codespan`,`br`,`del`,`text`].includes(i.type)){n+=e===!1?``:e??``;continue}}let o=i;switch(o.type){case`escape`:n+=t.text(o);break;case`html`:n+=t.html(o);break;case`link`:n+=t.link(o);break;case`image`:n+=t.image(o);break;case`checkbox`:n+=t.checkbox(o);break;case`strong`:n+=t.strong(o);break;case`em`:n+=t.em(o);break;case`codespan`:n+=t.codespan(o);break;case`br`:n+=t.br(o);break;case`del`:n+=t.del(o);break;case`text`:n+=t.text(o);break;default:{let e=`Token with "`+o.type+`" type was not found.`;if(this.options.silent)return console.error(e),``;throw Error(e)}}}return n}},J=class{options;block;constructor(e){this.options=e||b}static passThroughHooks=new Set([`preprocess`,`postprocess`,`processAllTokens`,`emStrongMask`]);static passThroughHooksRespectAsync=new Set([`preprocess`,`postprocess`,`processAllTokens`]);preprocess(e){return e}postprocess(e){return e}processAllTokens(e){return e}emStrongMask(e){return e}provideLexer(e=this.block){return e?W.lex:W.lexInline}provideParser(e=this.block){return e?q.parse:q.parseInline}};function Y(e,t){if(Array.isArray(t))for(let n=0;n<t.length;n++)e.push(t[n]);else e.push(t)}var Ft=class{defaults=te();options=this.setOptions;parse=this.parseMarkdown(!0);parseInline=this.parseMarkdown(!1);Parser=q;Renderer=K;TextRenderer=Pt;Lexer=W;Tokenizer=U;Hooks=J;constructor(...e){this.use(...e)}walkTokens(e,t){let n=[];for(let r of e)switch(Y(n,t.call(this,r)),r.type){case`table`:{let e=r;for(let r of e.header)Y(n,this.walkTokens(r.tokens,t));for(let r of e.rows)for(let e of r)Y(n,this.walkTokens(e.tokens,t));break}case`list`:{let e=r;Y(n,this.walkTokens(e.items,t));break}default:{let e=r;this.defaults.extensions?.childTokens?.[e.type]?this.defaults.extensions.childTokens[e.type].forEach(r=>{if(e[r]){let i=e[r].flat(1/0);Y(n,this.walkTokens(i,t))}}):e.tokens&&Y(n,this.walkTokens(e.tokens,t))}}return n}use(...e){let t=this.defaults.extensions||{renderers:Object.create(null),childTokens:Object.create(null)};return e.forEach(e=>{let n={...e};if(n.async=this.defaults.async||n.async||!1,e.extensions&&(e.extensions.forEach(e=>{if(!e.name)throw Error(`extension name required`);if(`renderer`in e&&e.renderer){let n=e.renderer,r=t.renderers[e.name];r?t.renderers[e.name]=function(...e){let t=n.apply(this,e);return t===!1&&(t=r.apply(this,e)),t}:t.renderers[e.name]=n}if(`tokenizer`in e&&e.tokenizer){if(!e.level||e.level!==`block`&&e.level!==`inline`)throw Error(`extension level must be 'block' or 'inline'`);let n=t[e.level];n?n.unshift(e.tokenizer):t[e.level]=[e.tokenizer],e.start&&(e.level===`block`?t.startBlock?t.startBlock.push(e.start):t.startBlock=[e.start]:e.level===`inline`&&(t.startInline?t.startInline.push(e.start):t.startInline=[e.start]))}`childTokens`in e&&e.childTokens&&(t.childTokens[e.name]=e.childTokens)}),n.extensions=t),e.renderer){let t=this.defaults.renderer||new K(this.defaults);for(let n in e.renderer){if(!(n in t))throw Error(`renderer '${n}' does not exist`);if([`options`,`parser`].includes(n))continue;let r=n,i=e.renderer[r];if(i===void 0)continue;let a=t[r];t[r]=(...e)=>{let n=i.apply(t,e);return n===!1&&(n=a.apply(t,e)),n===!1?``:n??``}}n.renderer=t}if(e.tokenizer){let t=this.defaults.tokenizer||new U(this.defaults);for(let n in e.tokenizer){if(!(n in t))throw Error(`tokenizer '${n}' does not exist`);if([`options`,`rules`,`lexer`].includes(n))continue;let r=n,i=e.tokenizer[r];if(i===void 0)continue;let a=t[r];t[r]=(...e)=>{let n=i.apply(t,e);return n===!1&&(n=a.apply(t,e)),n}}n.tokenizer=t}if(e.hooks){let t=this.defaults.hooks||new J;for(let n in e.hooks){if(!(n in t))throw Error(`hook '${n}' does not exist`);if([`options`,`block`].includes(n))continue;let r=n,i=e.hooks[r];if(i===void 0)continue;let a=t[r];t[r]=J.passThroughHooks.has(n)?e=>{if(t.options.async&&J.passThroughHooksRespectAsync.has(n))return(async()=>{let n=await i.call(t,e);return a.call(t,n)})();let r=i.call(t,e);return a.call(t,r)}:(...e)=>{if(t.options.async)return(async()=>{let n=await i.apply(t,e);return n===!1&&(n=await a.apply(t,e)),n})();let n=i.apply(t,e);return n===!1&&(n=a.apply(t,e)),n}}n.hooks=t}if(e.walkTokens){let t=this.defaults.walkTokens,r=e.walkTokens;n.walkTokens=function(e){let n=[];return Y(n,r.call(this,e)),t&&Y(n,t.call(this,e)),n}}this.defaults={...this.defaults,...n}}),this}setOptions(e){return this.defaults={...this.defaults,...e},this}lexer(e,t){return W.lex(e,t??this.defaults)}parser(e,t){return q.parse(e,t??this.defaults)}parseMarkdown(e){return(t,n)=>{let r={...n},i={...this.defaults,...r},a=this.onError(!!i.silent,!!i.async);if(this.defaults.async===!0&&r.async===!1)return a(Error(`marked(): The async option was set to true by an extension. Remove async: false from the parse options object to return a Promise.`));if(typeof t>`u`||t===null)return a(Error(`marked(): input parameter is undefined or null`));if(typeof t!=`string`)return a(Error(`marked(): input parameter is of type `+Object.prototype.toString.call(t)+`, string expected`));if(i.hooks&&(i.hooks.options=i,i.hooks.block=e),i.async)return(async()=>{let n=i.hooks?await i.hooks.preprocess(t):t,r=await(i.hooks?await i.hooks.provideLexer(e):e?W.lex:W.lexInline)(n,i),a=i.hooks?await i.hooks.processAllTokens(r):r;i.walkTokens&&await Promise.all(this.walkTokens(a,i.walkTokens));let o=await(i.hooks?await i.hooks.provideParser(e):e?q.parse:q.parseInline)(a,i);return i.hooks?await i.hooks.postprocess(o):o})().catch(a);try{i.hooks&&(t=i.hooks.preprocess(t));let n=(i.hooks?i.hooks.provideLexer(e):e?W.lex:W.lexInline)(t,i);i.hooks&&(n=i.hooks.processAllTokens(n)),i.walkTokens&&this.walkTokens(n,i.walkTokens);let r=(i.hooks?i.hooks.provideParser(e):e?q.parse:q.parseInline)(n,i);return i.hooks&&(r=i.hooks.postprocess(r)),r}catch(e){return a(e)}}}onError(e,t){return n=>{let r=n instanceof Error?n:Error(String(n));if(r.message+=`
Please report this to https://github.com/markedjs/marked.`,e){let e=`<p>An error occurred:</p><pre>`+L(r.message+``,!0)+`</pre>`;return t?Promise.resolve(e):e}if(t)return Promise.reject(r);throw r}}},X=new Ft;function Z(e,t){return X.parse(e,t)}function It(e,t){return X.parseInline(e,t)}Z.options=Z.setOptions=function(e){return X.setOptions(e),Z.defaults=X.defaults,ne(Z.defaults),Z},Z.getDefaults=te,Z.defaults=b;function Lt(...e){return X.use(...e),Z.defaults=X.defaults,ne(Z.defaults),Z}Z.use=Lt,Z.walkTokens=function(e,t){return X.walkTokens(e,t)},Z.parseInline=It,Z.Parser=q,Z.parser=q.parse,Z.Renderer=K,Z.TextRenderer=Pt,Z.Lexer=W,Z.lexer=W.lex,Z.Tokenizer=U,Z.Hooks=J,Z.parse=Z,Z.options,Z.setOptions,Z.walkTokens,Z.parseInline,q.parse,W.lex;var Q=e=>e.replace(/&/g,`&amp;`).replace(/</g,`&lt;`).replace(/>/g,`&gt;`).replace(/"/g,`&quot;`),Rt=e=>e.replace(/&lt;/g,`<`).replace(/&gt;/g,`>`).replace(/&quot;/g,`"`).replace(/&#39;/g,`'`).replace(/&amp;/g,`&`),zt=e=>/^https?:\/\//i.test(e);function Bt(e){if(zt(e)||e.startsWith(`/`))return e;let t=/^(?:\.\/)?([A-Za-z0-9_-]+)\.md(#.*)?$/.exec(e);if(t){let e=t[1]===`README`?`index`:t[1];if(ee(e))return(e===`index`?`/docs`:`/docs/${e}`)+(t[2]??``)}return e}function Vt(e){return(e??[]).map(e=>{let t=e;return t.type===`image`?t.text??``:t.tokens?.length?Vt(t.tokens):Rt(t.text??t.raw??``)}).join(``).trim()}function Ht(e,t){let n=``,r=new Map;return{html:new Ft({gfm:!0,walkTokens(e){if(e.type===`heading`){let t=e,i=Vt(t.tokens);t.depth===1&&!n&&(n=i);let a=i.toLowerCase().replace(/[^\w\s-]/g,``).trim().replace(/\s+/g,`-`)||`section`,o=r.get(a)??0;r.set(a,o+1),o&&(a=`${a}-${o}`),t.id=a}else if(e.type===`link`){let t=e;t.href=Bt(t.href)}else if(e.type===`image`){let n=e,r=/^(?:\.\/)?(?:docs\/)?images\/(.+)$/.exec(n.href);r&&(n.href=t.images[r[1]]??n.href)}},renderer:{heading(e){let t=e;return`<h${t.depth} id="${Q(t.id??``)}">${this.parser.parseInline(t.tokens)}</h${t.depth}>\n`},link({href:e,tokens:t}){let n=zt(e)?` target="_blank" rel="noopener noreferrer"`:``;return`<a href="${Q(e)}"${n}>${this.parser.parseInline(t)}</a>`},image({href:e,text:t}){return`<img src="${Q(e)}" alt="${Q(t)}">`},code({text:e,lang:t}){let n=(t??``).trim().split(/\s+/)[0];return`<div class="pulse-code" data-lang="${Q(n)}"><pre><code>${Q(e)}</code></pre></div>\n`},html({text:e}){return Q(e)},list({ordered:e,start:t,items:n}){let r=e?`ol`:`ul`;return`<${r}${e&&t!==``&&t!==1?` start="${t}"`:``}>${n.map(e=>this.listitem(e)).join(``)}</${r}>\n`},listitem(e){return`<li>${e.tokens.map(e=>this.parser.parse([e])).join(`
`).replace(/\n$/,``)}</li>`}}}).parse(e.replace(/\r\n?/g,`
`),{async:!1}).trim(),title:n}}var Ut=`# Pulse documentation

Pulse tells you which sender stopped sending to your Cribl sources, and why, even when the events carry no usable host field.

## What Pulse does

Pulse is a Cribl app for data-completeness monitoring. It learns which senders (hosts, firewalls, pods, sensors) send to each Cribl source and how often. It alerts through Cribl Search when one goes silent, arrives late or drops in volume, and explains the most likely cause.

* **Heartbeat per sender.** The bundled Stream pack emits one small metric per worker group, Cribl source and sender every minute.
* **Sender names when \`host\` is missing or useless.** Pulse tries common host fields, the syslog header, \`devname=\` and \`dvchost=\`, and the sender IP. You can also set a rule per Cribl source. A Key Advisor suggests the rule from real samples.
* **Learned cadence and tolerance per sender.** There is no host list to maintain. New senders are learned, and silent ones age out.
* **Root-cause hints.** Pulse separates one host, a shared cause, a whole Cribl source and a whole worker group. A collective silence sends one alert instead of one per sender.
* **Policies.** Maintenance windows, acknowledgements that end when the sender sends again, HA clusters, and classification rules that give new senders an owner and a criticality.
* **History.** Incidents, availability and flapping senders, all recomputed from the heartbeat.
* **Ask Pulse.** Ask questions in plain language. Changes come back as a plan you approve.

Pulse works with Stream, Search, Lake, and Cribl.Cloud and hybrid worker groups.

## When to use Pulse

* One of your 40 syslog senders stopped, and nobody noticed for two days.
* Cribl sources whose events say \`host=localhost\`, or have no host at all (datagen, raw TCP, REST collectors, PAN-OS CSV).
* Proving data completeness during a proof of value, or before a SIEM migration.

**Sender** means a device or host that sends events to a Cribl source. See the [glossary](glossary.md) for the other terms Pulse uses.

## Read the docs

### Getting started

* [Pulse documentation](README.md): this page.
* [Install Pulse](install.md): requirements, the three install methods and configuration.
* [First run and first day](first-run.md): deploy, the first heartbeats, and the first-day warm-up.

### Using Pulse

* [The screens](screens.md): Setup, Overview, Incidents and the sender page.
* [Policies](policies.md): maintenance windows, acknowledgements, mutes, HA clusters and classification rules.
* [Thresholds](thresholds.md): learned cadence and tolerance, and overrides.
* [Ask Pulse](ask-pulse.md): asking questions, and the AI providers.

### Alerts

* [Notification channels](channels.md): presets, create-only \`pulse_\` IDs and Send test.
* [Alert routing and notify settings](routing.md): routes, Final routes, and the notify settings.
* [Alert payload and PagerDuty](alert-payload.md): the webhook payload and PagerDuty auto-resolve.

### How Pulse works

* [Architecture](architecture.md): how the data moves between Stream, Lake and Search.
* [The Stream pack](stream-pack.md): what the pack does on each worker group.
* [Sender names](sender-names.md): the rule chain, the verdicts and the Key Advisor.
* [The Search chain and search load](search-chain.md): the saved searches and the load you choose.
* [Incident lifecycle](incidents.md): how incidents open, remind and resolve.

### Administration

* [What Deploy writes](deploy.md): what a deploy creates in Stream, Lake and Search.
* [Upgrading, backups and load switches](upgrading.md): reviewing changes, backups and switching loads.
* [Permissions and security](permissions.md): the Cribl API grants and external access.
* [Data and storage](data-storage.md): the datasets, the app's storage and removing Pulse.

### Troubleshooting

* [Health check](health-check.md): what each lane checks.
* [Health and Search runs](health-and-runs.md): the Health tab, the run Drawer, findings, Ask AI and Download for support.
* [Diagnostics bundle](diagnostics.md): building a bundle to send for support.
* [Common problems and known limits](common-problems.md): the usual fixes and the known limits.

### Reference

* [Glossary](glossary.md): the terms Pulse uses.
* [Saved searches](saved-searches.md): the \`pulse_*\` searches and their schedules.
* [Pack variables and heartbeat fields](pack-variables.md): the pack's variables and the fields of a heartbeat.
`,Wt='# Alert payload and PagerDuty\n\nThis page describes the JSON that Pulse sends to generic webhook and Teams targets, and how the PagerDuty Events v2 preset closes its own incidents. Channel setup is on the [Notification channels](channels.md) page, and which alerts reach which channel is on [Alert routing](routing.md).\n\n## Pulse alert event v1 (webhook payload)\n\nWebhook targets receive a JSON object as the message body. Map these keys in your receiver. The message is at most 1,000 characters.\n\n```json\n{"source":"pulse","v":1,"kind":"missing","state":"firing","event":"opened",\n "incident_id":"pulse:asset:wg-prod:in_syslog:fw01:1763459280","severity":"critical",\n "asset":"Paris edge firewall (fw01)","input":"in_syslog","worker_group":"wg-prod","criticality":1,"team":"network",\n "silent_min":12,"tolerance_s":300,"n_alerts":3,"others":"web02,web03",\n "summary":"P1 network: Paris edge firewall (fw01) stopped sending to in_syslog (wg-prod)","url":"https://example.cribl.cloud/search/jobs","at":"2026-11-18T10:00:00Z"}\n```\n\n| Field | Type | Description |\n|---|---|---|\n| `source` | string | Always `"pulse"`. |\n| `v` | number | Contract version. `1` in this release. |\n| `kind` | string | `missing`, `source_down` or `digest`. |\n| `state` | string | `firing` for `opened` and `reminder` events, `resolved` for `resolved` and `expired` events. Not sent for `digest`. |\n| `event` | string | `opened`, `reminder`, `resolved` or `expired`. See [Incident lifecycle](incidents.md). Not sent for `digest`. |\n| `incident_id` | string | The incident this event belongs to. It stays the same from `opened` to `resolved`, so a receiver can use it to deduplicate. Not sent for `digest`. |\n| `severity` | string | `critical`, `error`, `warning` or `info`, from criticality (P1 to P4). A route\'s *Severity* setting applies to PagerDuty only. |\n| `asset` | string | The sender, as Pulse shows it: the received name, or `<display> (<received>)` when the sender has a display name. Empty for `source_down` and `digest`. |\n| `input` | string | The Cribl source the alert is about. |\n| `worker_group` | string | The worker group that the Cribl source belongs to. |\n| `criticality` | number or null | Criticality from 1 (highest) to 4. `null` when unknown. |\n| `team` | string | The owning team. |\n| `silent_min` | number or null | Minutes since the sender last reported. `null` for grouped kinds. |\n| `tolerance_s` | number or null | The silence tolerance in seconds. `null` for grouped kinds. |\n| `n_alerts` | number | How many alerts this run produced. |\n| `others` | string | Other senders in the same alert, comma-separated and cut to 160 characters. For `missing`, up to 9 other silent senders. Empty when there are none. |\n| `summary` | string | The one-line human summary. |\n| `url` | string | Link to the Search results for this run. |\n| `at` | string | Time of the event, in ISO 8601 UTC. |\n\n## PagerDuty auto-resolve\n\nThe **PagerDuty (Events v2, auto-resolve)** preset sends events to `https://events.pagerduty.com/v2/enqueue`. It sends `event_action: trigger` for `opened` and `reminder` events and `event_action: resolve` for `resolved` and `expired` events. It uses `dedup_key = incident_id`, so PagerDuty closes the incident it opened without anyone closing it by hand. Use this preset in place of the plain PagerDuty preset if you want incidents to close themselves.\n\nThe plain PagerDuty preset (`pager_duty`) cannot resolve an incident, so it only receives `opened` and `reminder` events. Pulse never sends it `resolved` or `expired` events, even when *Send recovery notifications* is on, because PagerDuty would open each one as a new incident. The other targets on the same route still receive recoveries.\n',Gt=`# Architecture

Pulse watches your data without changing where it goes. It has three parts that work together: a Stream pack that counts events, a Lake dataset that keeps the counts, and Cribl Search jobs that decide whether a sender is still reporting. The Pulse app reads the results and shows them to you.

![The Pulse data cycle: Stream, Lake, Search and the app](images/data-cycle.svg)

## The parts

* **Cribl Stream (the pack).** The \`cribl-pulse\` Stream pack runs on each worker group you watch. It takes a copy of every event, keeps one heartbeat per sender per minute, and sends that heartbeat to the Lake. Your original event continues to your SIEM unchanged. See [Stream pack](stream-pack.md).
* **Cribl Lake.** The heartbeats are stored in the \`pulse_metrics\` dataset, and a 5-minute rollup is kept in \`pulse_metrics_5m\`. Each sender adds one heartbeat per minute, so the dataset stays small.
* **Cribl Search.** Pulse installs a chain of scheduled searches named \`pulse_*\`. They read the heartbeats, work out each sender's usual cadence, open and resolve incidents, and send alerts. How often they run is your choice; see [Search chain](search-chain.md).
* **The Pulse app.** The app shows the latest snapshot in Overview, Senders and Incidents, and stores its settings, mutes, acknowledgements and inventory in the app's own KV store. Pages read the snapshot, so opening Pulse costs Cribl Search almost nothing.

## The data cycle

1. **Copy.** Each watched Cribl source sends events through the route \`pulse_observer\`, which is at the top of the table and does not stop the event from continuing. The pack's pipeline finds the sender name, keeps one event per Cribl source and sender per minute, and emits the metric \`pulse.heartbeat\`.
2. **Store.** The heartbeat lands in \`pulse_metrics\`. Every 5 minutes, \`pulse_rollup\` writes the 5-minute rows to \`pulse_metrics_5m\`.
3. **Decide.** \`pulse_state\` reads the heartbeats and writes a snapshot of every sender. The incident writers open, remind and resolve incidents from that snapshot, and the alert searches send notifications to your targets.
4. **Show.** The app reads the latest snapshot. When you apply settings from Setup, the app publishes the lookups (overrides, the sender inventory, display names and maintenance windows) that the searches use.

## Where your data goes

The heartbeats, incidents and lookups all stay in Cribl Stream, Lake and Search. Only three things leave Cribl: Pulse calls the Cribl Marketplace anonymously to check for app updates, Ask Pulse calls the AI provider you choose, and alerts go to the notification targets you set up. Nothing else leaves Cribl.

## Next

* [Stream pack](stream-pack.md): what the pack does to each event.
* [Search chain](search-chain.md): the scheduled searches and the Search load you pick.
* [Sender names](sender-names.md): how a sender is named.
`,Kt=`# Ask Pulse

Ask Pulse answers questions about your senders in plain language. On Overview, select **Ask Pulse** (or **Deeper insights**) in the summary at the top, then type a question, for example *which senders are missing on syslog?* or *watch the paloalto source*.

## What Ask Pulse can do

* **Answer questions about the data.** Ask about missing, late or silent senders, a Cribl source, a worker group, or a time range. Pulse answers from the current state of the fleet, and runs a read-only search when it needs more detail.
* **Propose changes.** Ask it to mute or unmute a sender, acknowledge a silence, set a threshold, start a maintenance window, watch a worker group's sources, or turn alerts on or off. Ask Pulse never makes a change by itself.

Each proposed change comes back as a plan. Read the plan, then approve it to apply it. Changes take effect the same way they do when you make them on a page. Read-only searches run without asking.

Ask Pulse uses names the way the app shows them. A sender with a display name appears under that name, with its received name in brackets when they differ.

## AI providers

Ask Pulse needs an AI provider. Choose it in *Settings → General*, in the **AI** section, under **Provider**:

| Provider | What it uses |
|---|---|
| **Cribl AI** (default) | The AI Settings of your Cribl organization. No separate key is needed, and the question goes through Cribl. |
| **Anthropic** | The Anthropic API, with a model you choose. |
| **OpenAI** | The OpenAI API, with a model you choose. |

Cribl AI is the default, so a new install works without any outside account. Choose Cribl AI if your organization's data must stay with Cribl.

### Using Anthropic or OpenAI

If you choose Anthropic or OpenAI, Pulse sends your question and a summary of the current state of the fleet to that provider. The request goes through the Cribl platform proxy to the provider's public API. Enter the provider's API key in the same **AI** section. Pulse stores it encrypted in the app's key-value store, and the proxy adds it to each request, so the key is never shown in the app again.

Pulse calls the Cribl Marketplace anonymously to check for app updates. Ask Pulse calls the AI provider you choose. Alerts go to the notification targets you set up. Nothing else leaves Cribl. See [Permissions and security](permissions.md) for the external endpoints the app declares.

## Tips for good questions

* Name the Cribl source or the worker group when you can, for example *which senders on syslog stopped?*
* Give a time range for history, for example *which senders were missing last week?*
* Ask for a change in one sentence, and check the plan before you approve it.
`,qt=`# Notification channels

Pulse sends alerts to **Cribl notification targets**, the same targets Stream, Edge, Search, Monitors and Insights use. Each Cribl notification has exactly one target, so one failing channel can't silence the others. The targets you switch on in *Settings → Setup → Search → Channels* are set on separate notifications, one per target.

## Presets

Add a channel from *Settings → Setup → Search → Channels → Add channel*. Pulse offers five presets:

| Preset | Cribl type | What you enter |
|---|---|---|
| **Slack** | \`slack\` | An incoming webhook URL. The channel is fixed by the webhook. |
| **Microsoft Teams** | \`webhook\` (custom format) | A Workflows webhook URL. Pulse wraps the message in an Adaptive Card. |
| **PagerDuty** | \`pager_duty\` | A routing (integration) key and a default severity. |
| **PagerDuty (Events v2, auto-resolve)** | \`webhook\` (custom format) | A routing key. Resolved and expired incidents close the PagerDuty incident on their own. See [PagerDuty auto-resolve](alert-payload.md#pagerduty-auto-resolve). |
| **Webhook** | \`webhook\` (NDJSON, \`POST\`) | A URL and an auth method: none, bearer token or basic (username and password). |

**Email** is not a target Pulse creates. When the org has Cribl's \`system_email\` target, **Email** is the first choice in *Add a channel*, and Setup's *Before you deploy* card has *Email me…*. Enter recipients and save. Alerts then also go out through \`system_email\`. An org without that target sees Email disabled, with a link to Cribl's notification targets.

**AWS SNS** is listed in the create menu but is not created by Pulse. It needs AWS authentication choices (role, region, FIFO group), so the menu links to Cribl. See [AWS SNS](#aws-sns).

## Create only, with \`pulse_\` IDs

Pulse can only create targets. Every target it creates has an ID that starts with \`pulse_\`, for example \`pulse_slack_ops\`. Pulse never edits or deletes a target, so it cannot change a PagerDuty service or the built-in \`system_email\` target.

To edit or delete a channel, go to **Cribl → Settings → Notification targets**. Each row in the Channels table links there.

## Secrets

Pulse sends the URL, routing key or token once, when you click Create, and the request goes straight to Cribl. Cribl stores and encrypts it. Pulse does not store secrets: they are not written to app settings or to the app KV store, and they are cleared when the modal closes.

## Send test

*Send test* checks that a channel delivers:

1. Pulse creates or updates one saved search, \`pulse_notify_test\`, that prints a test message and is scheduled for the next whole minute (UTC). It sends to the chosen target through \`pulse_notify_test_notification\`.
2. Pulse watches the target's sent and error counts for up to 3 minutes.
3. Pulse shows the result: **Delivered**, **Failed (n errors)**, or **No answer yet, check the channel**.
4. Afterwards, Pulse disables \`pulse_notify_test\`, so it does not fire again.

Send test uses only the saved search and notification permissions that Pulse already has.

## AWS SNS

Create AWS SNS targets in Cribl, under **Settings → Notification targets**. Pulse does not create them, and you can then switch them on for alerts in Pulse like any other target.

Next: [Alert routing](routing.md) decides which channels get which alerts, and [Pulse alert event v1](alert-payload.md) describes what a webhook receives.
`,Jt=`# Common problems

## Known Limitations

* The heartbeat dataset must be named in \`config/policies.yml\`, because Search grants datasets by name. So must its \`_5m\` rollup dataset. A custom dataset name therefore needs both grants added and the app re-packaged.
* Hybrid groups write to Lake. The Search metrics store (PromQL monitors) waits on the hybrid → Search destination.
* A maintenance lookup holds one row per scope, so only one window per scope is active at a time.

## Troubleshooting

### The App Opens But Some Features Do Not Work

* Overview says "Pulse needs its lookups": open **Set up now** and apply the lookups plan shown there. Schedules and saved searches change only when you deploy from Setup.
* A 403 error names the \`policies.yml\` entry to add.
* The health check says *Alerts are paused until &lt;time&gt; UTC*: the rollup is not 24 h old and the searches are reading it. Set **Settings → Rollup: Off** and deploy Search to alert now, or wait until the rollup is ready.

### Sender Names Look Wrong

* Open Sender names, then **Choose key**. The Key Advisor listens to the Cribl source for live samples (pack 1.4+), or reads pack samples from the dataset on older packs.

### No Data After Deploy

Open **Settings → Setup → Health check** first. It shows which lane (Stream, Lake, Search, Alerts or Sender names) is failing and why.

* Heartbeats take about 15 minutes to arrive. If Overview still shows *No senders yet* after that, check that the worker group deployed successfully and that the watched sources receive events.
* If the lanes look fine but the first alert is late, remember that a new install learns for a day before incident alerts run. The Alerts page shows *Learning* until then. On *Every hour* an alert comes about 90 min after a sender goes silent, so wait for that before you assume the alert is broken.

### Download diagnostics

*Download diagnostics…* (Setup → the Cribl Search alerts card's ⋯ menu, the Health check header, and the error page) builds one zip to send for support. It only reads. It does not include secrets or notification-target configs. *Copy summary* puts the one-page summary on the clipboard. See [Diagnostics](diagnostics.md).
`,Yt="# Data and storage\n\n* **Lake dataset** (`pulse_metrics`, plus its 5-minute rollup `pulse_metrics_5m`): one heartbeat per sender per minute. From pack 1.4.0 the dataset holds heartbeats only. Raw samples are no longer written to it.\n* **App KV:** settings, overrides (mutes, thresholds, acknowledgements), inventory, HA clusters, classification rules, maintenance windows, sender keys per group, deployment records and the last two deploy runs, Search backups (5 rotating slots), and setup guidance state. AI API keys are written encrypted and cannot be read back by the browser.\n* **Search lookups** (published from KV): there are four.\n  * `pulse_overrides.csv`: mutes, thresholds and acknowledgements.\n  * `pulse_assets.csv`: owners, criticality and HA clusters. Each row carries a `display_name`.\n  * `pulse_maintenance.csv`: maintenance windows.\n  * `pulse_names.csv`: sender names and their display names.\n  * `pulse_state`, the scheduled search, reads three of these lookups: `pulse_maintenance.csv`, `pulse_overrides.csv` and `pulse_assets.csv`. Only `pulse_alert_missing` reads `pulse_names.csv`.\n* **Data stays in your Cribl environment.** Pulse calls the Cribl Marketplace anonymously to check for app updates. Ask Pulse calls the AI provider you choose. Alerts go to the notification targets you set up. Nothing else leaves Cribl (see [Permissions](permissions.md) for the external hosts).\n\n## Removing Pulse\n\nUninstalling the app does not remove what a deploy from Setup created in your environment, so the heartbeat history is kept. To remove it, delete:\n\n* the `pulse_observer` route, the `cribl-pulse` pack and the `pulse_lake` destination on each worker group, then commit and deploy;\n* the `pulse_*` scheduled searches, their notifications and the `pulse_*` lookups in Cribl Search;\n* the `pulse_metrics` and `pulse_metrics_5m` Lake datasets (and `pulse_metrics_pq`, `pulse_metrics_pq_5m` if they exist), if you do not want to keep the history;\n* any notification targets you created from Pulse, if nothing else uses them.\n",Xt=`# What Deploy writes

Deploy, from **Settings → Setup**, is the only step that changes your Cribl configuration. It shows a plan first, and nothing is written until you confirm it.

![What Deploy writes](images/08-deploy-writes.svg)

## Stream

On each worker group you tick, Deploy:

* installs the \`cribl-pulse\` Stream pack at version **1.4.0**;
* creates or updates the \`pulse_observer\` route and the \`pulse_lake\` destination;
* commits the change and deploys the group.

Pack 1.4.0 has three functions (Code, Suppress and Eval) and no sample capture.

## Pack variables

Deploy sets the pack variables it needs:

* \`PULSE_WORKER_GROUP\` names the worker group the pack runs on.
* \`PULSE_KEYS\` holds the sender keys for that group.

An upgrade resets the pack variables, so Deploy re-applies \`PULSE_WORKER_GROUP\` and \`PULSE_KEYS\` on the next run. Check the plan before you confirm it.

## Cribl Search

When Search is included, Deploy installs the scheduled searches and notifications, and publishes these lookups:

* \`pulse_overrides.csv\`: mutes, thresholds and acknowledgements.
* \`pulse_assets.csv\`: owners, criticality and HA clusters. Each row carries a \`display_name\`, so a sender can show a friendly name while its received name stays the key.
* \`pulse_names.csv\`: the sender names and their display names, read only by the missing-sender alert (\`pulse_alert_missing\`).
* \`pulse_maintenance.csv\`: maintenance windows.

Before it overwrites anything in Cribl Search, Deploy saves the Pulse saved searches, notifications and lookups that exist now in a backup (see [Upgrading](upgrading.md#backups)). When the rollup has no data yet, Deploy also primes it from the last hour of heartbeats, as a step you can skip.

Search can take more than 30 s to save a saved search, and the app proxy gives up on a call after 30 s. When that happens, Deploy reads the saved search back for about 80 s more and confirms that it landed, instead of failing the step. The step result names the searches that were confirmed this way.

## Lake

Deploy creates the heartbeat dataset (\`pulse_metrics\`) and its 5-minute rollup (\`pulse_metrics_5m\`) if they are missing. It does not edit or delete an existing dataset.

## If a step fails

A failed step shows its error, with **Retry from here** and **Skip**. Steps that already finished stay in place, and Pulse never sends a DELETE request.
`,Zt='# Diagnostics\n\n*Download diagnostics…* builds one zip to send for support. It only reads: it starts no search job and writes nothing. You can open it from three places:\n\n* **Settings → Setup**, the **Cribl Search alerts** card\'s ⋯ menu;\n* the **Health check** header;\n* the error page.\n\nBefore you download, you can leave out any section, and choose two privacy options:\n\n* **Hide email addresses** (on by default): each address becomes its first letter, `…` and the domain.\n* **Hide sender and host names** (off by default): each name becomes a short hash, the same hash in every file.\n\nThe zip does not include secrets or notification-target settings. *Copy summary* puts the one-page summary on the clipboard, which is useful for pasting into a ticket.\n\n## What the zip contains\n\n| File | What it holds |\n|---|---|\n| `README.md` | When the bundle was made, the file map and the privacy options used |\n| `AI-TRIAGE.md` | A triage playbook, for an AI or a person |\n| `summary.md` | Versions and search load, the health table, outdated objects, failed or late jobs, the last 10 Pulse notifications, the snapshot counts |\n| `env.json` | Pulse and Cribl versions, the host, the browser and theme, live or demo |\n| `health.json` | The [Health check](health-check.md) rows and what they were built from |\n| `search/saved.json`, `search/notifications.json` | Every `pulse_*` saved search and notification, in full |\n| `search/targets.json` | Notification targets: id and type only (no URL, token or routing key) |\n| `search/lookups.json` | The four Pulse lookups: header, row count and the first 20 rows |\n| `search/jobs.json` | `pulse_*` scheduled jobs of the last 24 h: status, times, CPU and error (no results) |\n| `search/drift.json` | Each Pulse search object compared with what this version writes |\n| `search/notifications-log.json` | The last 24 h of Pulse notification delivery |\n| `search/state.json` | The latest `pulse_state` run: counts by state and by Cribl source, up to 500 rows |\n| `stream/<group>.json` | For each watched worker group: the deployment record, pack version, route, destination and Cribl sources |\n| `kv/*.json` | App settings and records: settings (the AI provider and model, never a key), deployments, owners, overrides, maintenance windows, sender keys, the backup index and the last two deploy runs. Keys under `secrets/` and the backup slots are never read |\n| `client/errors.json` | The last 50 errors the app saw in the browser |\n\nA file that holds `{ "forbidden": "<path>" }` means the app lacks that grant (see [Permissions](permissions.md)).\n\n## AI triage\n\nThe zip includes `AI-TRIAGE.md`, a playbook that tells an AI (or a person) which files to read first for each kind of problem. If you want help reading the zip:\n\n1. Download the diagnostics zip. Choose **Hide sender and host names** if your organization requires it.\n2. Check `summary.md` first. Note each lane that shows a problem or a warning in the [Health check](health-check.md).\n3. Send the zip only to an AI provider your organization has approved, and ask it to follow `AI-TRIAGE.md`.\n4. Ask for the most likely cause of each problem, and for the Cribl screen that confirms it.\n5. Check each suggested fix yourself in Cribl before you change anything. Do not paste secrets or notification-target settings into a chat.\n',Qt=`# First run and first day

This page takes you from a fresh install to the first live data, and explains the warm-up that Pulse runs before it sends incident alerts.

## Getting started

Open **Settings → Setup**. In the **Stream** view, tick the worker groups you want Pulse on and choose **All** or pick sources for each group. Then, in the **Overview** view, click **Deploy everything**. One confirmation applies Stream (pack, route, destination and commit on each ticked group), the Lake dataset, and the Cribl Search saved searches, notifications and lookups in the same run.

Before you start, check the [install requirements](install.md#before-you-install).

## Settings → Setup

Setup is one page with three views: **Overview** (the summary, the Health check and **Deploy everything**), **Stream** (the worker groups and **Deploy Stream**) and **Search** (the Search load, the Cribl Search alerts, channels, routes and **Deploy Search**). Until the first deploy, Setup shows these as three guided steps (Choose worker groups, Set up alerts, Deploy), with *Skip the guide* to see the views directly.

* **Worker groups table** (Stream view). Each row is a worker group. Ticking a row selects the group. The **All / Pick** cell opens the Cribl source drawer: **All** covers every Cribl source in the group, and **Pick** lets you tick individual sources. Apply saves the choice, and Cancel leaves the row as it was. A filter box narrows the table, **New groups: All / Pick** sets how newly created groups are handled, and **Refresh** reloads the fleet.
* **Cribl Search alerts** (Search view). **Deploy Search** installs the saved searches, notifications and lookups. **Deploy everything** in Setup's Overview view installs them with the worker groups. The card's title row holds the **Schedules enabled** switch. A warning appears when some searches are outdated. The ⋯ menu holds **Backups…** and **Download diagnostics…**.
* **Summary bar.** Shows what the current selection will do: the ticked groups, their Cribl sources and, for Deploy everything and Deploy Search, the alerts. After a deploy it also shows *Last deploy <time> UTC* and **Show the past run**.
* **Show the plan** opens the run view: a table per lane with the step, its status, how long it took and its result. Before a deploy every step is waiting.
* **Deploy everything** (or **Deploy Stream** / **Deploy Search**) asks for confirmation, then opens that same view and applies the plan. While the steps run, the view says *Do not close this tab yet*, and the browser asks before the tab is closed. A failed row shows the error, with *Copy the error*, *Retry from here* and *Skip*. When the run finishes, **Show the past run** opens the last one.

**Demo data.** When Pulse runs in demo mode (\`npm run dev\`), Setup shows a five-group demo fleet and nothing is sent to Cribl. Deploy is disabled on demo data, and the page shows *Demo data — open Pulse in Cribl to deploy.*

### Typical Workflow

1. **Deploy.** Open **Settings → Setup**, tick the worker groups and the Cribl sources to watch in the **Stream** view, then click **Deploy everything** in the **Overview** view. One confirmation installs the pack, the route, the destination and the dataset, commits and deploys each ticked group, and installs the scheduled searches and notifications in Cribl Search. Schedules change only on that deploy.
2. **Sender names.** Once the first heartbeats are in, check that each Cribl source shows the number of senders you expect, and fix the ones that do not. Do not skip this step. See [Check the sender names](#check-the-sender-names).
3. **Overview.** Start your day here. The Incidents page shows history, and Policies holds maintenance windows, HA clusters and rules. See [The screens](screens.md).

### First run

Deploy Pulse from Setup: tick the worker groups, choose the Cribl sources, and click **Deploy everything**. Heartbeats take about 15 minutes to arrive after that, so the first results are not instant. Each new sender needs about 10 minutes of activity before Pulse knows its normal cadence, and until then it shows as *learning*.

Pulse shows one of three setup states:

| State | What Overview shows | What to do |
|---|---|---|
| Not deployed | *Pulse isn't watching anything yet*, with a **Set up Pulse** button | Run the deploy from Setup |
| Waiting | *No senders yet*. Setup's Overview view shows *Heartbeats take about 15 minutes* | Wait about 15 minutes, then click *Refresh* |
| Ready | Live data | Nothing. New senders are learned on their own. |

On the first visit in the *Not deployed* state, Pulse opens a short setup guide. To show it again, open **Settings → General** and click *Show the setup guide*.

**Is Pulse working?** Open **Settings → Setup → Health check**. It groups its checks into lanes (stream, lake, search, alerts and Sender names) and shows each one as passing, a warning or a problem. **Check again** re-runs the checks on demand. The health check only reads Cribl's state. It starts no search job.

**Nothing to maintain.** There is no host list. Pulse learns which senders send to each Cribl source and how often. New senders are added automatically, and silent ones age out.

## Check the sender names

Do this on every first run, once the first heartbeats are in (about 15 minutes after the deploy). Pulse watches **senders**, and it can only miss a dead sender it does not see. If a Cribl source names its senders wrongly, Pulse watches the wrong things, and nothing in Overview looks wrong:

* **Too few senders.** 40 firewalls sending through one syslog relay show as **one** sender (*By sender IP*). A whole Cribl source shows as one entity (*One per source*). Placeholder names such as \`localhost\` merge many devices (*Unreliable*). When one of those devices dies, the others keep the merged sender alive, so Pulse never reports it.
* **Too many senders.** A key that changes from event to event, such as a free-text field or a name with a process ID, splits one device into many. The same host seen as \`web01\` and \`web01.corp.local\` counts twice. These senders come and go, and each one that stops looks missing.

**1. Count the senders.** Open **Sender names**. For each Cribl source, compare the **Senders** column with the number of devices you know send to it: your CMDB, the syslog or firewall configuration, or the team that owns the devices. Read the examples in the **Sender names** column: they should be host names or addresses you recognise.

**2. Check the keys.** Click **Check all sources**. Pulse captures each Cribl source for 10 seconds and scores its sender key on those events. It changes nothing. See [Check all sources](sender-names.md#check-all-sources) for the results.

**3. Fix each source that does not match.**

| What you see | Fix |
|---|---|
| Fewer senders than devices: *One per source*, *Unreliable*, *By sender IP* behind a relay or load balancer, or *Better key* | **Choose key** opens the Key Advisor. Pick the rule that returns the real device name, often \`kv:devname\`, the syslog header or a host field, and choose **Apply plan**. |
| More senders than devices, or the same host under two spellings | Pick a stable key with **Choose key**. For a short name next to its FQDN, set the pack variable \`PULSE_ASSET_CASE\` to \`short\` on the worker group in Cribl. It applies to every Cribl source in the group, and a pack upgrade resets it (see [Pack variables](pack-variables.md)). |
| Names that are right but unreadable, such as IP addresses | Add [display names](sender-names.md#display-names-and-received-names). Only the label changes. |
| *No events* | The source sent nothing during the capture. Check again later, or check the source in Stream. |

**4. Count again.** New heartbeats use a new key within a minute of the deploy. Wait a few minutes, refresh Sender names, and check the **Senders** column again. Each new sender then needs about 10 minutes to learn its cadence.

**Fix the keys early, and cover the old names.** After a key change, the senders under the old names stop sending and turn missing. Pulse keeps tracking a silent sender for 24 h. Renaming many senders on one Cribl source at once can then open a Cribl source incident for the old names. On the first day, with Rollup on, Pulse sends no incident alerts, so fix the keys in the first hours after the deploy. Whenever you change the key of a source that is already alerting, first open a maintenance window of 24 hours on that Cribl source in [Policies](policies.md#maintenance-windows).

## First day

After your first deploy (or any deploy that leaves the rollup empty), Pulse **learns for a day** before it sends incident alerts. The states in the UI are live right away. That first install reads the rollup, and Cribl Search opens no incidents until the rollup's oldest bucket is at least 24 h old. Until then, Setup's health check and *Settings → Setup → Search* show when alerting begins.

A later deploy does not pause alerts that are already running. If Pulse is alerting from raw heartbeats, the deploy keeps that mode until the rollup is 24 h old, then offers *Deploy Search to switch*. If alerts are paused, the health check shows *Alerts are paused until <time> UTC*. To alert during the warm-up, set **Settings → General → Advanced → Rollup** to *Off* and deploy Search.

During a first-install warm-up, accept three limits:

* A sender that went quiet **before** the deploy is **never reported**. The first install does not read older raw data.
* A sender that dies **during** the warm-up gets **no alert of its own**. It shows as missing in the UI and in the first digest after the warm-up.
* **No incident alerts** fire during the first day. A reinstall or load switch keeps an existing rollup, so the warm-up does not restart unless the rollup is lost.

Economy · once a day has no rollup gate and no first-day wait.

### First-run checklist

* Open **Settings → Setup**, tick one worker group in the **Stream** view, click **Deploy everything** in the **Overview** view (**Deploy Stream** alone skips Cribl Search), and wait about 15 minutes for the first heartbeats. Incident alerts wait until the rollup holds 24 h, unless Rollup is off.
* Open **Sender names**. Check that every Cribl source shows the number of senders you expect, with real names, run **Check all sources**, and fix each source that does not match. See [Check the sender names](#check-the-sender-names).

## Next Steps

* Learn how the data moves between Stream, Lake and Search: [Architecture](architecture.md).
* Set up alert channels: [Notification channels](channels.md).
`,$t=`# Glossary

## Glossary

* **Sender** — an asset that sends events to a Cribl source.
* **Observed asset** — an asset that only appears inside other senders' events.
* **Cribl source** — an input in a Cribl worker group that receives events, such as a syslog or HTTP source. Pulse watches the senders of each Cribl source.

Pulse watches senders only. Data and API field names are unchanged (\`asset\`, \`asset_src\`, \`pulse_assets\`).
`,en=`# Health and Search runs

Open **Settings → Health** (\`/settings/health\`). The page only reads (GET requests). The one search it can start is the sender count over the last hour, described below.

## The Health tab

It shows when the checks last ran, with a **Check again** button, then the lane summaries and the checks table (see [Health check](health-check.md)). Setup keeps a one-line link to this tab.

The *Fleet size* check uses a count of the senders seen in the last hour. Pulse keeps that count for 1 hour. When you open the tab or choose **Check again**, Pulse uses the saved count if it is less than 1 hour old. If it is older, or there is none, Pulse runs a new one-hour count. The check says when the count was made. While a new count is running, or if it fails, the *Fleet size* row is not shown.

## Search runs

The **Search runs** table lists Pulse's scheduled searches with their start time, duration, CPU seconds, rows in and a verdict. Filter it with **Failed and slow** or **All**. A value Cribl does not report shows "—".

## The run Drawer

Choose a search in the table to open the Drawer. Its URL carries \`?job=<id>\`, so you can share it. When the last snapshot search failed, the **See why** fix on its health check (*Last … run* and *Newest heartbeat*) opens the same Drawer. The Drawer shows:

1. A **timeline** of the run.
2. The **findings** catalog entries that match: what went wrong, with quoted evidence, a "Follows from" tag when one finding causes another, and a fix button.
3. The **query** the run used, collapsed.

If Cribl refuses a read, the Drawer names the API path it could not read.

## Findings and what each fix means

Each finding matches a known signature, such as a run that hit its time limit, a failed daily count, or a search that was not deployed. A fix button does what its label says: for example **Deploy Search** redeploys the saved searches, and **Go to Overview** opens the page that shows the sender count. Nothing runs until you choose it. When no signature matches, the finding reads *Not recognised* and **Download for support** becomes the main button.

## Ask AI about this run

**Explain this run** sends a redacted summary of the run to the AI provider you set. Names of senders, hosts and addresses are replaced (redaction) before it leaves the app. You can ask follow-up questions. With an external provider and no saved key, the section shows a note instead.

## Download for support

**Download for support** saves \`<id>.tar.gz\`, the run's diagnostics without results. If it fails, open the run in Cribl Search and use the Cribl Search **Diagnostics → Exclude Results** option, then send that file.
`,tn=`# Health check

The Health check card sits under **Settings → Setup**. It reads only (GET requests) and never starts a search job. Its rows are grouped into five lanes, in this order:

| Lane | What it checks |
|---|---|
| **Stream** | On each deployed worker group: the Pulse pack version, the \`pulse_observer\` route (present, enabled, first and not final) and the Lake destination. |
| **Lake** | The heartbeat dataset (\`pulse_metrics\`) and its 5-minute rollup, and how old the newest heartbeat is. |
| **Search** | The saved searches and lookups: are they deployed by this Pulse version, enabled and on the expected schedule, did the last run finish on time, and is the rollup up to date. |
| **Alerts** | Whether an alert channel other than in-product notifications is set, whether every notification target in use still exists in Cribl, and whether alerts can fire now. For example, *Alerts are paused until &lt;time&gt; UTC* while the rollup is not yet 24 h old. |
| **Sender names** | Whether each Cribl source has real sender names, or only *Unreliable* or *One per source* verdicts. See [Sender names](sender-names.md). |

Each row has a status: **OK**, **Warning**, **Problem** or **Not checked**. The header says how many problems and warnings there are. A row with a **Fix** button links to the page where you can make the change.

Use **Download diagnostics…** in the card header to save a zip for support. See [Diagnostics](diagnostics.md).
`,nn="# Incident lifecycle\n\nPulse opens an incident when a sender or a whole Cribl source goes missing and closes it when the data comes back. By default, a Cribl source incident means at least 3 watched senders on that Cribl source, and at least half of them, went silent at once: Pulse then sends one alert for the Cribl source instead of one per sender. Incidents are stored in the search results of two saved searches, not in lookups. The history of incidents is on the Incidents page.\n\n![Incident lifecycle](images/06-incident-lifecycle.svg)\n\n## Ledgers\n\n- `pulse_ledger_asset` holds sender incidents. One row per incident, with `incident_id`, `opened_at`, `last_seen_at_open`, `notified_at`, `event`, `criticality`, `state` and the entity columns (`worker_group`, `input`, `asset`).\n- `pulse_ledger_source` holds Cribl source incidents, with `asset` empty, `crit_min` and `teams` instead of `criticality` and `team`, and the counts `s_live` and `s_missing`.\n\n## Events\n\nEach ledger row has an `event`:\n\n| Event | Meaning |\n|---|---|\n| `opened` | The entity is missing and eligible, and has no open incident. It is sent once. |\n| `open` | An incident that was already notified and is still open. It is kept in the ledger and not sent again. |\n| `reminder` | Sent every *Remind every* hours while the incident is still open. |\n| `held` | Not sent: a new incident inside the sender's quiet period. Only when *Quiet period per sender* is above 0. |\n| `resolved` | The entity is sending again (`ok` or `late`). It keeps the opener's `incident_id`. |\n| `expired` | The entity left the 24 h tracking window, so Pulse stopped tracking it. It is sent like a resolve, with the same `incident_id`. |\n| `none` | Nothing happened for this entity on this run. |\n\nOn the first run, senders that are already missing are written as `open` and nothing is sent, so installing Pulse does not set off an alert storm.\n\nOpening is based on state, not on a time window. A run that starts late or is skipped still opens the incident on its next run.\n\n## Incident ID\n\n`incident_id` is `pulse:<kind>:<worker_group>:<input>:<asset>:<opened_at>`. For Cribl source incidents, `<kind>` is `source` and the sender part is empty.\n\n`incident_id` uses the **received name**, not the display name. The received name is the key, so the ID stays the same when you rename a sender with a display name. The ID is stable from `opened` to `resolved` and is unique per incident. Receivers use it to thread or dedupe events.\n\nAlerts show the sender as `<display> (<received>)`, for example `fw-paris-01 (192.0.2.10)`. When no display name is set, the received name is shown alone. The `incident_id` itself always carries the received name.\n\n## Suppressions\n\nSuppressions (acknowledged, muted, or a maintenance window) only gate **opening**. A suppression that starts after an incident is open does not close it. The incident stays open quietly, with no reminders while the sender is acked, muted or in maintenance, and it resolves normally when the data returns.\n\n## Late or missing snapshots\n\nA late, skipped or lagging state snapshot does not close anything. If a writer run finds no fresh `pulse_state` rows, it keeps every open incident as it was. It only retries events that were not delivered yet: no new `expired`, no `resolved`, and a new `incident_id` is never opened for an outage that is still going on.\n\n## Delivery\n\nDelivery is confirmed against the alert search's own results. The writer compares its ledger with the `(incident_id, event)` pairs that the alert search has delivered. An `opened` or `reminder` that was not delivered is sent again with the same `incident_id`. A `resolved` or `expired` that was not delivered is sent again on the next run.\n\nDelivery is at least once, so a receiver may get the same event twice. Use `incident_id` and `event` to dedupe.\n\n## Reminders and quiet periods\n\n- **Remind every (hours)** sends a `reminder` every that many hours for an open incident. 0 turns reminders off.\n- **Quiet period per sender (minutes)** stops a flapping sender from alerting on every flap. After a sender's `opened` is sent, a new incident for the same sender within that many minutes is written as `held` and not sent. When the quiet period is up and the sender is still missing, Pulse sends that incident's `opened`. Only `opened` starts a quiet period: `resolved`, `expired` and `reminder` events are always sent.\n\nThe quiet period applies to sender incidents only, and it is checked once per Search load cycle. *Economy · once a day* has no incident ledger, so the setting does nothing there.\n\n## Pausing and resuming\n\n- **Pausing alerting** (switching to Economy): open incidents are paused. No resolved notification is sent while in Economy.\n- **Resuming alerting** (switching to Every 15 minutes, Every hour, or Every 5 minutes): senders missing now and seen in the last 24 hours are alerted once. Incidents that were still open before Economy resolve or expire.\n",rn=`# Install Pulse

Pulse is a Cribl app. You install it in your Cribl organization like any other app, then deploy it from its Setup page. This page covers what you need before you install, the three ways to install, and the settings that Pulse uses.

## Before You Install

* Cribl.Cloud or hybrid, with Cribl Search and Cribl Lake. Cribl 4.20.0 or later.
* An admin who can install packs, change routes, commit and deploy on the worker groups you want to watch.
* No external system is required. Pulse calls the Cribl Marketplace anonymously to check for app updates, Ask Pulse calls the AI provider you choose, and alerts go to the notification targets you set up. Nothing else leaves Cribl. Ask Pulse uses Cribl AI by default. Anthropic or OpenAI are optional and need your own API key. See [Ask Pulse](ask-pulse.md).

Installing the app changes nothing in your worker groups, Search or Lake. Those changes happen only when you deploy from Setup, as described in [First run](first-run.md).

## Installation

There are three ways to install Pulse. Choose the one that fits how your organization gets apps.

### Install From The Cribl Marketplace

1. In Cribl, open **Apps → Cribl Marketplace** and find **Pulse**.
2. Review the permissions and external access it declares (see [Permissions and security](permissions.md)), then install.

### Install From Git

1. Log in to Cribl and then click **Apps → View All**.
2. Click **Add App → Import from Git**.
3. Paste \`https://github.com/Cribl-Community/cc-pulse\` as the repo URL. Leave the branch as \`main\`, or enter a release tag such as \`latest\` to pin the last production release.
4. Click **Import**.

### Install From File

Download the \`.tgz\` from the [latest release](https://github.com/Cribl-Community/cc-pulse/releases/latest), then click **Add App → Import from File**.

## Configuration

Every setting has a safe default, so Pulse deploys with no configuration. The settings below are the ones you may want to review.

| Setting | Required | Description | Example | Scope |
|---|---|---|---|---|
| Lake dataset | Yes | Where heartbeats are stored (Settings → General) | \`pulse_metrics\` | per-app |
| Stream destination | Yes | Lake destination created on each group (Settings → General) | \`pulse_lake\` | per-app |
| Learning rule | No | tolerance = clamp(K × learned gap, min, max) (Settings → Thresholds) | K 3, 5 min to 4 h | per-app |
| Grace, lag, volume, collective silence | No | Alert tuning (Settings → Setup → Search, *Notify* card) | grace 0 s, delayed after 15 min | per-app |
| Sender key per source | No | Where the sender name lives (Sender names page) | \`csv:2 \\| ip\` | per worker group |
| AI provider | No | Cribl AI (default), Anthropic or OpenAI (Settings → General) | Cribl AI | per-app |

**Search load** (Settings → Setup → Search) sets how often Cribl Search runs Pulse's saved searches. Four loads exist, lightest first:

* **Economy · once a day** runs one roll call a day, at the time and in the time zone you choose. It sends no incident alerts. It suits fleets of up to 5,000 to 10,000 senders: its one search reads a day of heartbeats at once, and on a larger fleet it can run out of Search time and fail. Use Every hour or Every 15 minutes there.
* **Every hour** runs 145 searches a day and alerts about 90 min after a sender goes silent.
* **Every 15 minutes (recommended)** runs 600 searches a day and alerts about 27 min after.
* **Every 5 minutes (experimental)** runs about 3× the searches of every 15 minutes and alerts about 11 min after. It sits under *Advanced*, and it is meant for short tests on a small fleet.

Picking a load writes nothing to Cribl until you deploy from Setup. Until then, Cribl Search keeps the schedule it has. See [The Search chain and search load](search-chain.md) for the details.

## Next Steps

* Deploy Pulse and watch the first heartbeats arrive: [First run and first day](first-run.md).
* Learn what each screen shows: [The screens](screens.md).
`,an='# Pack variables\n\nThese are the variables of the `cribl-pulse` Stream pack, version 1.4.0. Set them on the pack in Cribl. An upgrade resets them, and Deploy re-applies `PULSE_WORKER_GROUP` and `PULSE_KEYS`.\n\n## Variables\n\n| Variable | Values | Default | Purpose |\n|---|---|---|---|\n| `PULSE_WORKER_GROUP` | a worker group name | `default` | The group the heartbeat is labelled with. Deploy sets it to the group\'s name. |\n| `PULSE_KEYS` | a JSON object, `{ "<input id>": "<key spec>" }` | `{}` | Maps a Cribl source (its input id, `type:id` or just `id`) to the way its sender name is read. Cribl sources not listed use `auto`. Set from **Sender names**. |\n| `PULSE_WEAK_HOSTS` | a list of placeholder hosts, in lowercase | `localhost`, `localhost.localdomain`, `127.0.0.1`, `::1`, `unknown`, `-`, `none`, `null`, `undefined` | Host values that are skipped when reading `host`. |\n| `PULSE_ASSET_CASE` | `keep`, `lower` or `short` | `keep` | `keep` as received, `lower` lowercase, `short` lowercase with the domain removed. |\n| `PULSE_SOURCE_LABEL` | text | `(source)` | The name used when no rule finds a sender name: the Cribl source is then watched as one entity. This is the case for a `none` spec and for the last step of `auto`. |\n\n## Key specs\n\nThe key specs for `PULSE_KEYS` are the ones in the pack README:\n\n| Spec | Takes the sender name (`asset`) from |\n|---|---|\n| `host` | the `host` field |\n| `field:<path>` | an event field, e.g. `field:host.name` |\n| `json:<path>` | a path in `_raw` parsed as JSON |\n| `syslog` | the hostname in an RFC 3164 / 5424 header |\n| `csv:<n>` | column n (0-based) of `_raw` |\n| `kv:<key>` | `key=value` or `key="value"` in `_raw` |\n| `ip` | the source IP, port stripped, IPv6-safe |\n| `source` | the `source` field |\n| `regex:<pattern>` | the first capture group |\n| `none` | no sender name: the source is one entity labelled `PULSE_SOURCE_LABEL` |\n\nChain fallbacks with ` | `, for example `kv:devname | ip`. `auto` tries host, common host fields, the syslog header, `kv:devname`, `kv:dvchost`, `ip`, then the source-level entity. The rule that matched is written to `asset_src`.\n\n## Heartbeat fields\n\nThe heartbeat, `pulse.heartbeat`, is emitted once per (worker group, input, `asset`) every 60 s.\n\n| Kind | Names |\n|---|---|\n| Fields | `_metric`, `_value` (events in the minute), `bytes`, `event_lag_s` |\n| Dimensions | `worker_group`, `input`, `asset`, `asset_src`, `worker` |\n',on="# Permissions\n\nThe app runs in Strict mode (`policiesOnly`): it can call only the Cribl API paths listed in `config/policies.yml`, whatever the signed-in user's own role allows. A missing grant returns 403, and the UI names the path to add.\n\n## Cribl API Endpoints Used\n\nThis table lists every grant in `config/policies.yml`.\n\n| Method | Endpoint | Purpose |\n|---|---|---|\n| GET | `/system/info` | The Cribl version |\n| GET | `/system/logs/notifications.log` | Diagnostics bundle: the last 24 h of notification delivery |\n| GET | `/master/groups` | List worker groups |\n| GET, PATCH | `/master/groups/*` | Read a group; deploy its committed config |\n| POST | `/version/commit` | Commit a change |\n| GET | `/m/*/system/inputs`, `/m/*/system/inputs/*` | List the Cribl sources of a group |\n| POST | `/m/*/system/capture` | Key Advisor: a short live capture of raw events from a Cribl source (the sample is shown in the UI only; the app does not store it) |\n| GET, POST | `/m/*/system/outputs` | List destinations; create the Lake destination |\n| GET, PATCH | `/m/*/system/outputs/*` | Read and update the Lake destination |\n| GET, PATCH | `/m/*/routes/*` | Read and update the `pulse_observer` route |\n| GET, POST, PUT | `/m/*/packs` | List, install and upgrade the pack |\n| GET, PATCH | `/m/*/packs/*` | Read and update the installed pack |\n| GET, PATCH | `/m/*/p/*` | Pack variables (worker group, sender keys) |\n| GET | `/m/*/p/*/system/inputs`, `/m/*/p/*/system/inputs/*`, `/m/*/p/*/routes`, `/m/*/p/*/routes/*` | Read the pack's inputs and routes (edits made on the group) |\n| GET, POST | `/products/lake/lakes/default/datasets` | List datasets; create the heartbeat dataset and its rollup |\n| GET | `/products/lake/lakes/default/datasets/*` | Read a dataset (it is never edited or deleted) |\n| GET | `/m/default_search/search/datasets/pulse_metrics`, `.../pulse_metrics_5m`, `.../pulse_metrics_pq`, `.../pulse_metrics_pq_5m` | Read the heartbeat datasets. Search grants datasets by name, with no wildcard |\n| GET | `/m/default_search/search/datasets/$vt_results` | Read the results of earlier Pulse searches |\n| GET | `/m/default_search/search/srr/exportToLake` | Lets the rollup search write its 5-minute rollup to Lake |\n| GET, POST | `/m/default_search/search/jobs`, `/m/default_search/search/jobs/*` | Run the detection queries and read their results; the measured search cost |\n| GET, POST | `/m/default_search/search/saved` | List and create the scheduled searches |\n| GET, PATCH | `/m/default_search/search/saved/*` | Read and update a scheduled search |\n| GET, POST | `/m/default_search/notifications` | List and create notifications |\n| GET, PATCH | `/m/default_search/notifications/*` | Read and update a notification |\n| GET, POST, PUT | `/m/default_search/system/lookups` | List and publish the Pulse lookups |\n| GET, PATCH | `/m/default_search/system/lookups/*` | Read and update a Pulse lookup |\n| GET, POST | `/notification-targets` | List notification targets; create one (Pulse never edits or deletes a target) |\n| GET | `/notification-targets/*` | Read a notification target |\n| POST | `/ai/q/agents/open_investigator` | Cribl AI for Ask Pulse |\n\n## Live capture\n\nKey Advisor takes a short live capture of raw events from one Cribl source, so it can show a sample and suggest a sender rule. The grant is `POST /m/*/system/capture`. It allows the app to start a capture on any Cribl source of any worker group, whatever the signed-in user's own role allows. Captured events are shown in the UI only. Pulse does not store them in KV, in the pack or in Lake.\n\nBecause the grant applies to every group, share the app only with people who may see raw events from those Cribl sources.\n\n## Changes need your confirmation\n\nPulse never sends a DELETE request and never edits or deletes a Lake dataset. Changes to your Cribl configuration (pack, route, destination, dataset, scheduled searches, notifications, lookups) are shown as a plan and run only after you confirm it.\n\n## External API Access\n\n### Default Configuration\n\n* `config/policies.yml`: the Cribl API grants above.\n* `config/proxies.yml`: the Cribl Marketplace catalog, for the update check, and two optional AI providers, used only if you choose them for Ask Pulse.\n\n### External Endpoints\n\n| Host | Path | Method | Used when | Credentials |\n|---|---|---|---|---|\n| `marketplace.cribl.io` | `/api/v1/apps/dispensary` | GET | Always: the update check, about 5 seconds after Pulse loads and then every 6 hours | None. The call is anonymous and sends nothing about your environment |\n| `api.anthropic.com` | `/v1/messages` | POST | AI provider is set to Anthropic | `x-api-key` header, injected by the platform proxy from encrypted app KV |\n| `api.openai.com` | `/v1/chat/completions` | POST | AI provider is set to OpenAI | `Authorization: Bearer` header, injected by the platform proxy from encrypted app KV |\n\nPulse calls the Cribl Marketplace anonymously to check for app updates. Ask Pulse calls the AI provider you choose. Alerts go to the notification targets you set up. Nothing else leaves Cribl: the platform proxy blocks any host or path not listed in `config/proxies.yml`.\n\nWhen you choose Anthropic or OpenAI, Ask Pulse sends that provider your question and a short status summary: counts per state, Cribl source and worker group names, up to 60 sender names with their owner and criticality, and the names of suspicious and unowned senders. Query results and raw events are not sent.\n\n## Security\n\nPulse runs inside your Cribl environment. Keys for AI providers are written encrypted and cannot be read back by the browser. Review the grants in `config/policies.yml` and the hosts in `config/proxies.yml` at install time.\n",sn=`# Policies

Policies decide when silence is expected, which senders cover for each other, and how new senders are classified. Open them from *Settings → Policies*, which has three tabs: **Maintenance**, **HA clusters** and **Classification**.

## Maintenance windows

A maintenance window says that silence is expected. Inside a window, a silent sender is not alerted and shows as *Maintenance*.

To schedule a window:

1. Choose **Applies to**: *Everything*, a worker group, or one Cribl source on a worker group. The helper text shows how many senders the scope covers today.
2. Choose **Starts**: *Now*, *In 1 hour*, *Tonight at 22:00* or *In a day*.
3. Enter **Lasts (hours)**, and an optional **Reason**.
4. Select **Schedule window**.

The most specific window wins: a Cribl source first, then a worker group, then everything. One window per scope is active at a time.

The **Windows** list shows each window as *Active*, *Scheduled* or *Ended*, with its time range and reason. Select **End now** on an active window, or **Cancel** on a scheduled one, to remove it. Pulse asks you to confirm first. The affected senders alert normally again.

Saving a window publishes it to the Search lookup \`pulse_maintenance.csv\`. The senders it covers change state at once.

## Acknowledgements and mutes

Two actions quiet a sender without changing its configuration:

* **Acknowledge** tells Pulse you know about a silence. Pulse asks you to confirm first. The acknowledgement ends by itself when the sender sends again, or after a day at most, so a new silence alerts normally. **Remove acknowledgement** on the sender page ends it early.
* **Mute 4 h** stops alerts for a sender for four hours. Use it for a sender you expect to stay quiet for a while. **Unmute** ends it early. Ask Pulse can propose a mute of a different length.

Both are on the sender page. You can also acknowledge a missing sender with **Ack** in the **Needs attention** list on Overview. Acknowledged and muted senders show their own state, *Acknowledged* or *Muted*, on the screens.

## HA clusters

An HA cluster groups senders that back each other up, such as a firewall pair, domain controllers or a load-balanced pool. A silent member stays *Covered by HA* while enough of the other members keep sending. Pulse alerts only when the cluster itself is at risk.

To create a cluster on the **HA clusters** tab:

1. Enter a **Name**.
2. Enter **Members**: at least two sender names, separated by commas. Pulse checks each name against the senders it knows.
3. Select **Create cluster**.

Each cluster section shows how many members are sending, and the **Minimum share up**. The default is 50%. Set your own value on the cluster and Pulse alerts when fewer than that share of its members send.

Cluster membership is stored with each sender. Classification rules can set it too.

## Classification rules

Classification rules give new senders an owner, a criticality, an environment and an HA cluster, the moment they appear. Use them when a name tells you what the sender is.

To add a rule on the **Classification** tab:

1. Enter **Sender name matches**, a regular expression that is not case-sensitive, for example \`^fw-|^pa-\`.
2. Optionally enter **On sources matching**, to limit the rule to Cribl sources whose name matches.
3. Set **Criticality**, **Owning team**, **Environment** and **HA cluster** as needed.
4. Check the line *Matches N senders today*, then select **Add rule**.

Rules are applied in order, and the first match wins. A value you type for a sender on its own page always wins over a rule. Each saved rule lists how many senders it matches, and **Remove** deletes it.

Saving a rule publishes it to the Search lookup \`pulse_assets.csv\`.
`,cn="# Alert routing\n\nBy default every alert goes to the targets under *Everything else*. Routes let you send some alerts elsewhere. Configure them in *Settings → Setup → Search → Routing*. The targets themselves are set up under [Notification channels](channels.md).\n\n## Routes\n\n- **Routes are ordered.** Pulse checks them top to bottom. You can have up to 5 routes. Use the up and down arrows to reorder them.\n- **Matchers** decide whether a route applies. A route can match on:\n  - **Alert kinds:** *Missing sender* (`missing`, a sender went silent), *Source down* (`source_down`, a whole Cribl source stopped sending) and *Digest* (`digest`, a grouped summary). Empty means all kinds.\n  - **Max criticality:** the route applies to senders at this criticality or more critical (*P1 only* to *P1–P4*). *Any criticality* matches every alert.\n  - **Team:** the sender's owning team, as set on the sender page or by a classification rule.\n  - **Source:** a single Cribl source. *Any source* matches every one.\n\n  All matchers on a route must match (they are AND-ed). A route with no matchers matches every alert.\n- **Final routes.** When a route is marked *Final* and matches an alert, no later route sees that alert. Alerts that match no final route fall through to the next route and, if nothing else matches, to *Everything else*. Non-final routes do not stop later routes, so one alert can reach several routes. The count and the *(+N more: …)* list in a route's message cover only the alerts that route received.\n- **Everything else** is the default route. It receives every alert that no final route matched. It uses the targets you set under *Channels*. It is always last and cannot be removed.\n- **Notification IDs.** Each saved search keeps its `pulse_` prefix. Every notification has one target. The first default target gets `<search>_notification`, and each further default target gets `<search>_notification__<targetId>`. A route is `<search>_route_<rid>`, where `<rid>` is `r1` to `r5` and stays the same when you edit or reorder the route. Each target of a route gets its own notification, `<search>_route_<rid>__<targetId>`. When a search writes result slots, `_s1` to `_s4` copies such as `<search>_notification_s1` hold the extra result slots of the same notification. The roll call uses `pulse_roll_call_notification`, or `pulse_roll_call_notification__<targetId>` per target. The older IDs from before this scheme, which end in `_slack` or `_json`, are disabled, never deleted. Pulse cannot delete notifications, so you can remove a disabled one yourself in Cribl Search.\n- **Message format per target type:**\n\n  | Target type | Format | What it sends |\n  |---|---|---|\n  | Slack | Slack message (`slack`) | One line in Slack mrkdwn with a link to the incident view |\n  | Email, bulletin, SNS, PagerDuty | Text (`text`) | The alert sentence, counts and links. PagerDuty gets the summary line, up to 1,000 characters, with severity from the route |\n  | Generic webhook, Teams | JSON (`json`) | The Pulse alert event v1 described in [Pulse alert event v1](alert-payload.md), as a JSON string |\n\n- **Removed routes are disabled, not deleted.** When you delete a route, change it so it no longer matches its saved search, or switch a channel off under *Channels*, Pulse disables the notification that belonged to it the next time you apply the plan. A disabled notification stays visible in Cribl and sends nothing. Pulse cannot delete notifications, so you can remove a disabled one yourself in Cribl Search if you no longer need it.\n\n## Settings\n\nThe **Notify** card in *Settings → Setup → Search* has three options. They decide which incident events are sent, and how often. The incident events themselves are described in [Incident lifecycle](incidents.md).\n\n- **Send recovery notifications** (default on). When off, every route sends only `opened` and `reminder` events, and no `resolved` or `expired` events.\n- **Remind every (hours)** (default 0). When above 0, an open incident sends a `reminder` every that many hours. 0 turns reminders off.\n- **Quiet period per sender (minutes)** (0 to 1440, default 0 = off). It stops a flapping sender from alerting on every flap. After a sender's `opened` is sent, a new incident for the same sender within that many minutes is written as `held` and not sent. When the quiet period is up and the sender is still missing, Pulse sends that incident's `opened`. If the sender is back first, the held incident is dropped with no message and no `resolved`, because nothing was announced. Only `opened` starts a quiet period: `resolved`, `expired` and `reminder` events are always sent as before, so PagerDuty Events v2 still auto-resolves. The sender stays on the board as missing the whole time; unlike *Mute*, only the repeated messages stop.\n\n  The quiet period applies to sender incidents only, not to source incidents. It is checked once per Search load cycle: every 5 minutes, every 15 minutes or every hour, so on *Every hour* a quiet period under 60 minutes does nothing. *Economy · once a day* sends no incident alerts, so the field is disabled there. If one Pulse run is skipped or finds no fresh data, a flapping sender can alert one extra time. A new quiet period takes effect when you deploy Search; until then, Setup shows it as a change not deployed yet.\n",ln="# Saved searches\n\nPulse runs scheduled searches in your Cribl environment. Each one is named `pulse_*` and has `keepLastN: 2`, so only the two latest job records are kept. The exception is the routing searches (`pulse_route_*`) on Every 15 minutes and Every hour. They keep 4 and 3, because each one checks its own past results so it never sends an alert twice. The load you pick sets how many runs there are:\n\n| Load | Runs a day | Alert delay | Notes |\n|---|---|---|---|\n| Economy · once a day | 1 | none (no incident alerts) | One roll call, `pulse_roll_call`, at the time and in the time zone you choose |\n| Every hour | 145 | about 90 min | About one twelfth of Every 5 minutes |\n| Every 15 minutes (recommended) | 600 | about 27 min | The same chain on a 15-minute cadence, 4 minutes between steps |\n| Every 5 minutes (experimental) | 1,752 | about 11 min | Under *Advanced*; about 3× every 15 minutes |\n\nThe table below lists the seven searches of the 5-minute chain (the Every 5 minutes load). Their crons are the 5-minute ones.\n\n| Search | Reads | Cron (UTC) | Offset |\n|---|---|---|---|\n| `pulse_state` | Heartbeats (`pulse_metrics`, `pulse_metrics_5m`) and three lookups: `pulse_maintenance`, `pulse_overrides`, `pulse_assets` | `*/5 * * * *` | 0 |\n| `pulse_ledger_asset` | `$vt_results` of `pulse_state`, its own previous run and `pulse_alert_missing` | `2-59/5 * * * *` | 2 |\n| `pulse_ledger_source` | `$vt_results` of `pulse_state`, its own previous run and `pulse_alert_source_down` | `2-59/5 * * * *` | 2 |\n| `pulse_rollup` | Heartbeats (`pulse_metrics`) | `3-59/5 * * * *` | 3 |\n| `pulse_alert_missing` | `$vt_results` of `pulse_ledger_asset` and of its own past runs, and the `pulse_names` lookup (display names) | `4-59/5 * * * *` | 4 |\n| `pulse_alert_source_down` | `$vt_results` of `pulse_ledger_source` and of its own past runs | `4-59/5 * * * *` | 4 |\n| `pulse_source_digest` | `$vt_results` of `pulse_state` | `7 * * * *` (hourly) | 7 |\n\n* **The 5-minute cycle.** The searches run as a chain, each a couple of minutes after the one it reads, so it reads a finished run. `pulse_state` runs at minute 0, 5, 10, and so on. The two ledger writers run 2 minutes later and open, remind and resolve incidents from the `pulse_state` snapshot. The two alert searches run 2 minutes after the writers and send the ledger events they have not sent yet. `pulse_rollup` runs at minute 3 and writes the 5-minute rollup (`pulse_metrics_5m`); it never reads `$vt_results`. `pulse_source_digest` runs once an hour and reads the `pulse_state` snapshot.\n* **Other loads.** **Every hour** runs the six searches once an hour instead (`pulse_rollup` at :03, `pulse_state` at :05, the ledger writers at :15, the alert searches at :25, and the digest at minute 15 of the roll-call hour): 145 searches a day. **Every 15 minutes** runs the chain with `pulse_state` on `*/15`, the writers on `4-59/15`, `pulse_rollup` on `3-59/15`, the alert searches on `8-59/15`, and the digest at :07: 600 searches a day. **Economy · once a day** disables all seven and runs one search, `pulse_roll_call`, once a day at the time and in the time zone you choose. It reads the heartbeats, its own previous run and five lookups. Its notification is sent by a second search, `pulse_roll_call_notify`, which reads the roll call's result every hour for six hours after it and sends each run once. It suits fleets of up to 5,000 to 10,000 senders: its one search reads a day of heartbeats at once, and on a larger fleet it can run out of Search time and fail. Use Every hour or Every 15 minutes there.\n* **What scans the dataset.** Only `pulse_state` and `pulse_rollup` scan the heartbeat dataset. The ledger writers, the alert searches and the digest read earlier results in `$vt_results`.\n",un=`# The screens

This page describes the main screens in Pulse: Setup, Overview, Incidents, Worker groups, the sender page and Sender names. The sidebar lists Overview, Incidents, Senders, Worker groups and Sender names. Setup lives under *Settings*.

## Setup

*Settings → Setup* is where you deploy Pulse to your worker groups. It shows one plan for the whole fleet, in three views:

* **Overview.** A summary of the Stream and Search parts, the Health check once Pulse is deployed, and **Deploy everything**, which deploys both.
* **Stream.** The worker groups. Tick a worker group to include it. A group with no workers cannot be ticked. In **Sources to watch**, *All* watches every Cribl source in the group, and *Pick* opens a drawer where you tick individual sources. **What the deploy does** shows, for each ticked group, that Pulse installs or upgrades the pack, the destination and the route, then commits and deploys. An unticked group shows *not in this deploy*. **Deploy Stream** deploys only the worker groups.
* **Search.** The *Before you deploy* card (how often Pulse checks, the Search load, and where alerts go), the **Cribl Search alerts** card, the channels, the routes and the notify settings. Nothing here is written until you deploy. **Deploy Search** deploys only the saved searches, notifications and lookups.
* **Show the plan** opens the run view, with one row per step. Each Deploy button asks for one confirmation, then runs the plan in that view. Do not close the tab while it runs.

## Overview

Overview answers one question: who stopped sending, and why.

* **Summary.** One sentence on what is wrong right now. **Ask Pulse** opens a box that answers questions in plain language. See [Ask Pulse](ask-pulse.md).
* **Health tiles.** The share of senders reporting now, how many are missing (and how many of those are critical), and availability compared with the previous period.
* **Fleet heartbeat.** Events across every watched Cribl source. The dashed line is the number of senders reporting. A red band marks when fewer senders reported than usual.
* **Needs attention.** Missing senders first, then by criticality, then by how far past their tolerance. *Ack* acknowledges a sender until it sends again. See [Policies](policies.md).
* **Time range.** One range for every chart on the page.

## Incidents

The Incidents page lists every silence that went past its tolerance in the range you pick. Silences that started together on one Cribl source are merged into one entry.

* The tiles at the top count incidents in the range and how many are still open, shared causes (several senders that stopped within 2 minutes), flapping senders, and availability.
* The **Timeline** tab shows incidents per hour, stacked by reason, and a feed of each incident with its sender and its Cribl source, newest first.
* The **Least available** tab ranks senders by availability, least available first.
* The **Flapping** tab lists the senders with three or more incidents in the range, which often means their tolerance is too tight.

How an incident opens, reminds and resolves is described in [Incident lifecycle](incidents.md).

## Worker groups

The Worker groups page shows each worker group and the Cribl sources on it.

* For each worker group: its health, the number of senders, the number of Cribl sources, and how many senders are missing and late.
* For each Cribl source: its health, how many senders report now out of the total, the number missing, and the mix of states.
* Select a group or a source to see its senders, their state, criticality and owner.

## The sender page

Select any sender name to open its page. It answers: why is this one missing?

* **Actions.** *Acknowledge* (it ends when the sender sends again, or after a day), *Mute 4 h*, *Tune threshold* and *Edit sender info*.
* **The numbers behind the alert.** How long the sender has been silent, how often it normally sends, the tolerance that gives, and its availability.
* **Why it is missing.** How Pulse identifies this sender, and the most likely cause. When several senders stopped together on the same Cribl source, Pulse points at a shared cause, such as a deploy, a network segment or a common forwarder.
* **Activity.** Events per 5 minutes over 6 hours, or per 10 minutes over 24 hours. Shaded areas are silences, red when longer than the tolerance. Sender info (owner, criticality, runbook) sits beside the chart.
* **Checks.** The reasoning, one line per check: past tolerance or not, whether the Cribl source still receives from other senders, and whether the worker group is still sending.
* **Alerting for this sender.** The tolerance the learning rule gives, and an override if you want a different one. See [Thresholds](thresholds.md).

## Sender names

The Sender names page shows how Pulse finds each sender's name in every Cribl source, and how to fix it when the \`host\` field is missing or useless. The full rule chain is in [Sender names](sender-names.md).

### The Cribl sources table

The table has one row per Cribl source, worst first. Its columns are:

* **Cribl source** and its worker group.
* **Name quality**: the verdict for the source. It is one of four:
  * **Identified**: the senders have real names, not only IP addresses.
  * **By sender IP**: Pulse uses the sender IP address as the name. This is common behind relays and NAT, which can hide the real senders.
  * **Unreliable**: the names are placeholders, such as \`localhost\`, so senders cannot be told apart.
  * **One per source**: the whole Cribl source is one entity. Pulse still alerts when it goes quiet, but it cannot name the senders.
* **Senders**: the number of senders on the source.
* **Found by**: the rule that matched each sender, such as the host field or the sender IP.
* **Sender names**: the first few names. A received name that a display name replaces is shown in grey beside it.
* **Key rule** and **Check**: the saved rule, and the result of a check of the source against its samples.

For a source marked *Unreliable* or *One per source*, select **Choose key** to open the Key Advisor. It listens to the Cribl source for a few seconds, suggests rules from real events, and shows which sender each rule would give. Apply the rule to the worker group from the drawer. Use **Check all sources** to score every source at once, without changing any key.

### Display names

The **Display names** card overrides a received name that is hard to read. Alerts and the app then show the display name.

* **Add** creates a display name for one received name.
* **Paste CSV** takes lines of \`received,name\` from a spreadsheet. Preview them first, then save the valid rows. A header row \`received,name\` is ignored.
* Each row shows the received name, the Cribl sources it appears on, the display name, and when it was last seen. A name not seen for 24 hours is marked as such.
* Saving a change replaces the Search lookups \`pulse_names.csv\` and \`pulse_assets.csv\` after you confirm.

The received name is the key Pulse receives in heartbeats. It does not change in searches or links.

## See also

* [Ask Pulse](ask-pulse.md)
* [Policies](policies.md)
* [Thresholds](thresholds.md)
* [Glossary](glossary.md)
`,dn="# The Search chain and search load\n\nPulse runs its work as scheduled searches in Cribl Search. Each one is named `pulse_*` and has `keepLastN: 2`, so only the two latest job records are kept. The exception is the routing searches (`pulse_route_*`) on Every 15 minutes and Every hour. They keep 4 and 3, because each one checks its own past results so it never sends an alert twice.\n\n![The Cribl Search chain on the Every 15 minutes load](images/05-search-chain.svg)\n\n## Search load\n\n**Search load** (Settings → Setup → Search) sets how often Cribl Search runs Pulse's saved searches. Four loads exist, lightest first. **Economy · once a day** runs one roll call a day at the time and in the time zone you choose (who is reporting, who is missing), with no incident alerts; it carries its result forward between runs, and the history charts read raw data on demand instead of running on every tick. It suits fleets of up to 5,000 to 10,000 senders: its one search reads a day of heartbeats at once, and on a larger fleet it can run out of Search time and fail. Use Every hour or Every 15 minutes there. **Every hour** runs 145 searches a day and alerts about 90 minutes after a sender goes silent. **Every 15 minutes (recommended)** runs 600 searches a day and alerts about 27 minutes after. **Every 5 minutes (experimental)** runs 1,752 searches a day, about 3× every 15 minutes, and alerts about 11 minutes after; it sits under *Advanced*, you tick *I understand every 5 minutes is experimental* to choose it, and an install already on it sees a switch prompt in Settings → Setup → Search. Cribl Search is shared by everyone on the org: when it is busy, Pulse's searches start late and alerts arrive later than the schedule says, so 5 minutes is for short tests on a small fleet, not for production. The heartbeat stays at 60 seconds on purpose: a slower heartbeat changes no worker CPU or memory and only saves a little Lake storage, while the Search runs are where the cost is, so the load is what changes. Picking a load writes nothing to Cribl until you deploy from Setup; until then Cribl Search keeps the schedule it has. Searches that a load does not use are disabled, never deleted.\n\n| Load | Searches a day | Alert delay | Notes |\n|---|---|---|---|\n| Economy · once a day | 1 | none (no incident alerts) | One roll call, `pulse_roll_call`, at the time and in the time zone you choose |\n| Every hour | 145 | about 90 min | About a quarter of Every 15 minutes |\n| Every 15 minutes (recommended) | 600 | about 27 min | The same chain on a 15-minute cadence, 4 minutes between steps |\n| Every 5 minutes (experimental) | 1,752 | about 11 min | Under *Advanced*; about 3× every 15 minutes |\n\n## The 5-minute chain\n\nThe table lists the seven searches of the 5-minute chain. The other loads use the same names with different crons.\n\n| Search | Reads | Cron (UTC) | Offset |\n|---|---|---|---|\n| `pulse_state` | Heartbeats (`pulse_metrics`, `pulse_metrics_5m`) and 3 lookups: `pulse_overrides`, `pulse_assets` and `pulse_maintenance` | `*/5 * * * *` | 0 |\n| `pulse_ledger_asset` | `$vt_results` of `pulse_state`, its own previous run and `pulse_alert_missing` | `2-59/5 * * * *` | 2 |\n| `pulse_ledger_source` | `$vt_results` of `pulse_state`, its own previous run and `pulse_alert_source_down` | `2-59/5 * * * *` | 2 |\n| `pulse_rollup` | Heartbeats (`pulse_metrics`) | `3-59/5 * * * *` | 3 |\n| `pulse_alert_missing` | `$vt_results` of `pulse_ledger_asset` and its own past runs, and the `pulse_names` lookup for the alert label | `4-59/5 * * * *` | 4 |\n| `pulse_alert_source_down` | `$vt_results` of `pulse_ledger_source` and its own past runs | `4-59/5 * * * *` | 4 |\n| `pulse_source_digest` | `$vt_results` of `pulse_state` | `7 * * * *` (hourly) | 7 |\n\n* **The 5-minute cycle.** The searches run as a chain, each a couple of minutes after the one it reads, so it reads a finished run. `pulse_state` runs at minute 0, 5, 10, and so on. The two ledger writers run 2 minutes later and open, remind and resolve incidents from the `pulse_state` snapshot. The two alert searches run 2 minutes after the writers and send the ledger events they have not sent yet. `pulse_rollup` runs at minute 3 and writes the 5-minute rollup (`pulse_metrics_5m`); it never reads `$vt_results`. `pulse_source_digest` runs once an hour and reads the `pulse_state` snapshot.\n* **Other loads.** **Every hour** runs the six searches once an hour instead (`pulse_rollup` at :03, `pulse_state` at :05, the ledger writers at :15, the alert searches at :25, and the digest at minute 15 of the roll-call hour). **Every 15 minutes** runs the chain with `pulse_state` on `*/15`, the writers on `4-59/15`, `pulse_rollup` on `3-59/15`, the alert searches on `8-59/15`, and the digest at :07. **Economy · once a day** disables all seven and runs one search, `pulse_roll_call`, once a day at the time and in the time zone you choose.\n* **Maintenance windows.** `pulse_state` checks every maintenance window in one lookup. When windows overlap, a Cribl source window wins over a group window, which wins over a fleet window.\n* **What scans the dataset.** Only `pulse_state` and `pulse_rollup` scan the heartbeat dataset. The ledger writers, the alert searches and the digest read earlier results in `$vt_results`.\n* **Compute now.** The app does not recompute the state on its own. When the snapshot is missing or too old, the Overview shows a *Snapshot not used* warning. Use **Compute now** there to run the state computation once.\n\n## Changing the load\n\nChanging the search load is make-before-break: the new schedules are turned on before the old ones are turned off. Switching to Economy pauses open incidents: no resolved notification is sent while in Economy, and PagerDuty incidents stay open until you switch back or resolve them there. Resuming alerting (Economy to any other load) alerts once for each sender that is missing now and was seen in the last 24 hours.\n",fn=`# Sender names

Sender names shows how Pulse names each sender in every Cribl source it watches, even when the host field is missing or useless. It is the page under **Sender names** in the app; the route is \`/sender-names\`.

![Sender names: how the pack names the sender](images/03-sender-names.svg)

## The rule chain

For each event on a Cribl source, Pulse first checks whether a key rule is set for that source in \`PULSE_KEYS\`. If one is, Pulse uses that rule chain, for example \`kv:devname | ip\` or \`csv:2\` (PAN-OS serial). If none is set, Pulse runs the automatic chain and the first usable value wins:

1. **host**: the host field, unless it is a placeholder.
2. **Common host fields**: hostname, host.name, Computer, device_name and similar.
3. **Syslog header**: the hostname in an RFC 3164 or RFC 5424 header.
4. **kv:devname**: \`devname=\` in the raw event (Fortinet).
5. **kv:dvchost**: \`dvchost=\` in the raw event (CEF).
6. **Sender IP**: the port is stripped, and IPv6 is handled. Shown as *the sender IP*.
7. **Cribl source**: nothing found, so the whole Cribl source is one entity.

Rules every step follows:

- Placeholder values are skipped: \`localhost\`, \`127.0.0.1\`, \`::1\`, \`unknown\`, \`-\`, \`none\`, \`null\` and similar values listed in \`PULSE_WEAK_HOSTS\`.
- The rule that matched is kept in \`asset_src\`, so the page can show how each sender was found.
- An optional case rule (\`PULSE_ASSET_CASE\`) can keep, lower or shorten names: \`WEB01.corp.local\` becomes \`web01\` with \`short\`.

## Key rule syntax

A key rule tells Pulse where to read the sender name in each event. Set it in the **Key rule** field of the Key Advisor. Chain several rules with \`" | "\`, for example \`json:deviceName | ip\`: Pulse uses the first one that returns a usable value.

| Rule | What it does |
|---|---|
| \`host\` | Uses the host field of the event. |
| \`field:hostname\` | Uses the parsed field \`hostname\`. |
| \`field:host.name\` | Uses the parsed field \`host.name\`. |
| \`json:deviceName\` | Reads \`deviceName\` from the raw event, when the event is a JSON object. |
| \`json:observer.hostname\` | Reads the nested path \`observer.hostname\` from the raw event, when it is a JSON object. |
| \`kv:devname\` | Reads \`devname=\` from the raw event (Fortinet). |
| \`csv:2\` | Uses the second comma-separated value of the raw event (PAN-OS serial). |
| \`syslog\` | Uses the hostname in the syslog header (RFC 3164 or RFC 5424). |
| \`ip\` | Uses the sender IP, with the port stripped. |
| \`regex:dvc=(\\S+)\` | Uses the first capture group of the pattern on the raw event. |
| \`none\` | Uses no sender name: the whole Cribl source is one sender. |
| \`json:deviceName \\| ip\` | Reads \`deviceName\` from the raw JSON. When it is missing, uses the sender IP. |

\`json:\` reads the raw event when it is a JSON object. When Cribl has already parsed the JSON into fields, use \`field:\` with the same path.

## The four verdicts

Sender names gives each Cribl source one of four verdicts. The labels are the ones shown in the **Name quality** column and the metric cards.

| Verdict | Meaning |
|---|---|
| **Identified** | Names come from the host, a host field, syslog or a key rule. |
| **By sender IP** | Works, but relays, NAT and load balancers merge senders behind one IP. |
| **Unreliable** | Placeholder or free-text names. Pick a key. |
| **One per source** | No sender name: the whole Cribl source is one entity. |

Only **Identified** and **By sender IP** are healthy. **Unreliable** and **One per source** raise a check in Health with a link to Sender names.

## Check all sources

**Check all sources**, above the table, scores the sender key of every Cribl source at once. It captures each source live (10 seconds, two sources at a time, never stored) and changes no key. Each row's **Check** column then shows the result:

| Result | Meaning |
|---|---|
| **OK** | The saved key, or the automatic chain, is the right one for this source. |
| **Better key** | Another rule finds more senders on the same events. The cell shows the rule and how many senders it finds. |
| **Looks like a relay** | Many devices arrive from one sender IP. Pick a key that is inside the event. |
| **No events** | Nothing arrived during the capture. |
| **Capture failed** | The capture did not run, for example because a worker has \`remote_capture\` disabled. |

*N names would change* under a result counts the senders that a new key would rename. Click a result to open the Key Advisor on that source. On a first run, follow [Check the sender names](first-run.md#check-the-sender-names).

## The Key Advisor (Choose key)

Use the **Choose key** button on a Cribl source (**Change** when it is already identified) to open the Key Advisor. It works on a live capture:

1. Opening the drawer captures the Cribl source live: 10 seconds, up to 100 events, never stored.
2. It ranks every candidate key on those events. Or select a name in an event and choose **Which rule finds it?** to list the rules that return it.
3. Pick one and choose **Apply plan**. Pulse sets \`PULSE_KEYS\` on the worker group, then commits and deploys. New heartbeats use the key within a minute of the deploy.

If the capture returns no events or fails (for example, a worker has \`remote_capture\` disabled), the advisor reads raw samples from the dataset instead. Only groups still on pack 1.3.0 write those. **Capture 25 s** tries again with a longer capture. If the saved keys do not load, the **Key rule** column shows *Keys did not load* and the button is disabled until they do.

Every heartbeat records the rule that matched in \`asset_src\`. The **Found by** column shows it, and the **Key rule** column shows the rule saved in \`PULSE_KEYS\`.

## After you change a key

When you change the key of a Cribl source, its senders get new names. The source then shows a notice:

- **Waiting**: the count has not yet had time to see the new names. It shows when the count updates.
- **Late**: the count should have updated by now, but has not. Check the source, or use **Count now**.
- **Counted**: the senders have been counted under the new key.

**Count now** counts the senders of the changed key on demand. It is read-only: it shows a summary sentence and changes nothing in the app or in Search.

**Retire old names** mutes the old sender names of the changed key, so they stop showing as missing. A muted name comes back into the list only when it leaves the 24 h window. Pulse asks you to confirm first, because this rewrites the Search lookup \`pulse_overrides.csv\`, and each muted name gets a note that says why. Clearing a tick in the list only leaves that name out of the mute: it does not unmute a name that is already muted. To unmute a name early, for example when you revert the key and the old name sends again, open its sender page and choose **Unmute**.

## During a gap

When the daily count is missing or failed, **Sender names** shows a notice with a **See why** link to [Health and Search runs](health-and-runs.md). Below it, a census table lists, for each Cribl source, the senders the last census found.

| Column | Meaning |
|---|---|
| **Source** | The Cribl source. |
| **Senders** | How many senders the census saw. |
| **Sample names** | Opens a Drawer with a few example sender names. |

Key hints in the Sample names Drawer:

- **ip**: the names are IP addresses. Choose a key that carries a host name.
- **host**: the names are host names. Check that they are the ones you expect.
- **custom rule**: a rule you wrote found the names. Check the rule if they look wrong.

In the load picker, the **senders** count shows how many senders the last census found, and a recommendation suggests the load that fits that count.

## Display names and received names

A **received name** is the name Pulse gets from the event. It stays the key for incidents, acks and links. A **display name** is a label you set to replace an unreadable received name. Only the label changes, not the Stream pack.

For example, \`192.0.2.10\` can show as \`fw-paris-01\`. Alerts then read \`fw-paris-01 (192.0.2.10)\`. Add display names in **Sender names → Display names**, or in the drawer.

Display names are stored in the app's KV store. Each save, and each deploy, republishes two Search lookups: \`pulse_assets.csv\` (its \`display_name\` column, read by \`pulse_state\`) and \`pulse_names.csv\` (read only by \`pulse_alert_missing\`, for the alert label). Paste \`received,name\` lines to add many at once; a header row is ignored. A name you remove from the app is removed from both lookups the next time they are published.
`,pn="# The Stream pack\n\nThe `cribl-pulse` Stream pack is the part of Pulse that runs in your worker groups. For every event it sees, it produces at most one heartbeat metric, `pulse.heartbeat`, per Cribl source (`input`) and sender each 60 seconds. The pack is installed by Pulse and is version **1.4.0**.\n\n![What the cribl-pulse Stream pack does to each event](images/02-stream-pack.svg)\n\n## What it emits\n\nEach heartbeat is a metric with these fields:\n\n* `_metric` is `pulse.heartbeat` and `_value` is the number of events in the minute.\n* `bytes` and `event_lag_s` describe the volume and the delay.\n* Dimensions: `worker_group`, `input`, `asset`, `asset_src` (the rule that named the sender), and `worker`.\n\nYour original events are not changed or removed. The pack works on a copy, and the metric is sent to the Lake.\n\n## The three functions\n\nThe heartbeat pipeline, `pulse_heartbeat`, has three functions after the comment:\n\n1. **Code** works out the sender name. It applies the key spec set for the Cribl source in `PULSE_KEYS`, or `auto` when none is set, and writes the rule to `asset_src`.\n2. **Suppress** keeps one event per Cribl source and sender every 60 seconds. The rest are counted, not sent.\n3. **Eval** builds the metric-shaped heartbeat from the event that was kept, using the count from Suppress.\n\nThe route that feeds the pipeline sits at the top of the table with *final* turned off, so your existing routes still receive every event. Its filter matches the Cribl sources you watch. When you watch them all, it skips the Cribl internal inputs.\n\n## Variables\n\nSet these on the pack, or let the Pulse app set them at deploy time.\n\n| Variable | Default | What it does |\n|---|---|---|\n| `PULSE_WORKER_GROUP` | `default` | Stamped as `worker_group` on every heartbeat |\n| `PULSE_KEYS` | `{}` | Maps a Cribl source to a key spec, such as `syslog`, `csv:2`, `kv:devname` or `kv:devname \\| ip`. Cribl sources not listed use `auto` |\n| `PULSE_WEAK_HOSTS` | localhost, `unknown`, `-` and similar | Host values that identify nothing; the resolver skips them |\n| `PULSE_ASSET_CASE` | `keep` | `keep` as received, `lower`, or `short` (lowercase, domain removed) |\n| `PULSE_SOURCE_LABEL` | `(source)` | Name used when no rule identifies a sender; the Cribl source is then one entity |\n\nKey specs include `host`, `field:<path>`, `json:<path>`, `syslog`, `csv:<n>`, `kv:<key>`, `ip`, `source`, `regex:<pattern>` and `none`. With `auto`, the pack tries the host field, common host fields, the syslog header, `kv:devname`, `kv:dvchost`, the source IP, and finally the source-level entity.\n\n## Samples and live capture\n\nVersion 1.4.0 does not attach raw samples to the heartbeat. The Key Advisor in the Pulse app uses a **live capture** from the Cribl group instead: a short, on-demand sample of raw events that you start from the app.\n\n### Groups still on 1.3.0\n\nIf a worker group has not been upgraded, its pack is still 1.3.0. That version adds a second suppress, controlled by the `PULSE_SAMPLE` setting, which marks the first 3 heartbeats of each Cribl source's 15-minute window and adds `raw_sample`, `fields_json` and `src_ip` to those events only. The other heartbeats are the same as in 1.4.0. Upgrade the group to stop the extra fields.\n",mn=`# Thresholds

Pulse does not ask you for a host list or a fixed timeout. It learns how often each sender normally sends, and sets a tolerance from that. This page explains the rule, how to preview a change on the **Thresholds** page (*Settings → Thresholds*), and how to override one sender.

## Learned cadence and tolerance

For each sender, Pulse learns its **learned gap**: the normal time between its events. A sender is *late* when it has been silent for 60% of its tolerance, and *missing* when it has been silent for longer than its tolerance.

The tolerance comes from one formula:

\`\`\`
tolerance = clamp(K × learned gap, minimum, maximum)
\`\`\`

* **K** is the multiplier, by default 3 ×.
* **Minimum tolerance** is the floor, by default 5 minutes.
* **Maximum tolerance** is the ceiling, by default 4 hours.

A sender that sends every 10 seconds gets the minimum. A sender that sends once an hour gets three hours, which is inside the ceiling. A sender that sends once a day is held to the maximum.

New senders stay in *learning* until Pulse knows their normal cadence, which takes about 10 minutes of activity. Learning senders do not alert.

## Preview a rule

The **Thresholds** page lets you test a rule before it goes live.

1. Move the **K × learned gap**, **Minimum tolerance** or **Maximum tolerance** slider. The minimum and maximum use a log scale.
2. Read the **Every sender against the rule** chart. Each dot is a sender. A dot above the red line is missing, and a dot in the late band is late. The live rule is drawn for comparison.
3. Read **Impact vs live**: how many senders would be missing and late now, and how many alerts the rule would have sent over the range.
4. Read **Changes state** to see which senders change state.
5. Select a dot to replay that sender's silences over the range. Its learned gap and tolerance are shown beneath the replay.

The **Show** list limits the chart to all senders, critical (P1) senders only, or one worker group.

Nothing changes while you preview. Use **Reset to live** to go back to the current rule. Select **Save rule** to apply it.

## Save a rule

When you save a rule, the Pulse pages use it at once. The scheduled alert searches in Cribl Search keep running the previous rule until you re-apply alerting from *Settings → Setup*. The **Rule saved** message links to that step.

## Overrides

Some senders need a different tolerance from the rule. You can set an override for one sender:

1. Open the sender's page.
2. In the **Alerting for this sender** card, enter a **Tolerance override (seconds)**.
3. Select **Save override**.

A sender with an override keeps that tolerance, and the rule does not apply to it. The Thresholds page marks such a sender as *per-sender override* in its replay. To go back to the rule, select **Use the rule** in the same card.

The **Tune threshold** button on the sender page opens the Thresholds page for that sender, so you can preview the rule against it.
`,hn=`# Upgrading Pulse

**The popup.** When a newer Pulse is listed in the Cribl Marketplace, a small popup appears in the bottom-right corner with **Open Apps to update** and **What's new**. Pulse checks the Marketplace listing about 5 seconds after it loads and then every 6 hours. Click **Later** to hide it for this visit. Until Pulse is listed in the Marketplace, the popup stays silent.

**Who upgrades.** An Organization administrator upgrades Pulse in Cribl: **Apps → Installed → ⋯ → Upgrade**. Pulse does not upgrade itself.

**Nothing in Cribl changes until you deploy.** An upgrade replaces the app code only. Saved searches, notifications, lookups and Stream packs keep their current state. The version line in Setup shows the installed Pulse version. When the release changes something in Cribl, an upgrade banner appears on Overview and Setup and says what will change. Click **Review changes** to see those changes, then deploy from Setup.

## Review changes

**Review changes** opens the *What this deploy changes* drawer. It has up to four sections, and empty sections are hidden:

* **Your setting changes:** settings you changed that differ from what is deployed now (for example, a load or a route).
* **From the upgrade** (titled with the two versions, for example *From the upgrade 0.2.24 → 0.2.25*): the release summary, and the saved searches, notifications, lookups and Stream pack changes that come with the new version.
* **Edited in Cribl:** objects that were changed in Cribl Search since Pulse deployed them. For each one, choose **Overwrite (backup kept)**, the default, or **Keep mine**. **Keep mine** leaves that object as it is and marks its row *kept, not upgraded*. The choice lasts for this visit only.
* **Edited on worker groups:** if you edited the Pulse pack on a Stream worker group, Pulse keeps that edited pack and does not upgrade it. The group row shows \`edited on the group\` and \`pack kept (edited)\`. To replace your edits with the shipped pack, open the group's ⋯ menu and choose **Replace edits and upgrade the pack…**. The confirmation lists the edits that will be lost. Before the pack is replaced, Pulse saves the group's current pack export as a backup.

The deploy confirmation repeats these changes in its *What changes* column before anything is written.

## Backups

Before Pulse overwrites anything in Cribl Search, it saves what it is about to change. Backups are kept in **5 rotating slots**. When all 5 slots are full, the oldest one is overwritten. Pulse never deletes a backup.

To see the slots, open Setup, choose ⋯ on the **Cribl Search alerts** card, and choose **Backups…**. Each row shows when it was saved, the Pulse version, the load and what it holds. **Restore…** writes the slot back after a confirmation that names the saved searches, notifications and lookups it will overwrite. Restoring affects Search only. It does not touch Stream.

Stream keeps its own commit history, so each Stream group's previous commit is still available in Stream. The confirmation shows the commit before the deploy.

## Safe load switches

Changing the search load (for example, Every 15 minutes to Economy) is make-before-break:

* Pulse writes the new load's searches first, then turns off the old load's searches. If a step fails in between, both loads stay on, and Setup says so with a **Retry** button. Pulse never leaves you with no schedule running.
* **Prime the rollup** is a separate, announced step when the rollup has no buckets yet. It runs after the new schedules are on and reads the last hour of raw heartbeats (one-off). **Skip** is allowed: the rollup then fills itself over the lookback, and alerts start once its history is 24 h old; until then, history reads that need an older window may use raw data. A failed or skipped prime does not fail the switch.
* **Resuming alerting** (Economy to Every 15 minutes, Every hour, or Every 5 minutes): senders missing now and seen in the last 24 hours are alerted once. Incidents that were still open before Economy resolve or expire.
* **Pausing alerting** (switching to Economy): open incidents are paused. No resolved notification is sent while in Economy, and PagerDuty incidents stay open until you switch back or resolve them there. The confirmation shows how many incidents are open.
`,gn=new URL(`02-stream-pack-CUI-77-u.svg`,import.meta.url).href,_n=new URL(`03-sender-names-DwMpm02V.svg`,import.meta.url).href,vn=new URL(`05-search-chain-DgIN_5An.svg`,import.meta.url).href,yn=new URL(`06-incident-lifecycle-BrUym92b.svg`,import.meta.url).href,bn=new URL(`08-deploy-writes-DbdN-ACL.svg`,import.meta.url).href,xn=new URL(`data-cycle-DLte81T3.svg`,import.meta.url).href,Sn=new URL(`screen-asset-BPLwLIfk.png`,import.meta.url).href,Cn=new URL(`screen-overview-BymPOar9.png`,import.meta.url).href,wn=new URL(`screen-setup-C8_CLd0r.png`,import.meta.url).href,Tn=Object.assign({"../../docs/README.md":Ut,"../../docs/alert-payload.md":Wt,"../../docs/architecture.md":Gt,"../../docs/ask-pulse.md":Kt,"../../docs/channels.md":qt,"../../docs/common-problems.md":Jt,"../../docs/data-storage.md":Yt,"../../docs/deploy.md":Xt,"../../docs/diagnostics.md":Zt,"../../docs/first-run.md":Qt,"../../docs/glossary.md":$t,"../../docs/health-and-runs.md":en,"../../docs/health-check.md":tn,"../../docs/incidents.md":nn,"../../docs/install.md":rn,"../../docs/pack-variables.md":an,"../../docs/permissions.md":on,"../../docs/policies.md":sn,"../../docs/routing.md":cn,"../../docs/saved-searches.md":ln,"../../docs/screens.md":un,"../../docs/search-chain.md":dn,"../../docs/sender-names.md":fn,"../../docs/stream-pack.md":pn,"../../docs/thresholds.md":mn,"../../docs/upgrading.md":hn}),En=Object.assign({"../../docs/images/02-stream-pack.svg":gn,"../../docs/images/03-sender-names.svg":_n,"../../docs/images/05-search-chain.svg":vn,"../../docs/images/06-incident-lifecycle.svg":yn,"../../docs/images/08-deploy-writes.svg":bn,"../../docs/images/data-cycle.svg":xn,"../../docs/images/screen-asset.png":Sn,"../../docs/images/screen-overview.png":Cn,"../../docs/images/screen-setup.png":wn}),Dn=(e,t)=>Object.fromEntries(Object.entries(t).map(([t,n])=>[t.slice(t.indexOf(e)+e.length),n])),On=Dn(`/docs/`,Tn),kn=Dn(`/docs/images/`,En),$=f(),An=e=>e===`index`?`/docs`:`/docs/${e}`,jn=v.map(e=>({key:e.key,name:e.title,subItems:e.pages.map(e=>({key:e.slug,name:e.title,href:An(e.slug)}))})),Mn=e=>`${v.find(t=>t.pages.some(t=>t.slug===e))?.key??``}::${e}`;function Nn(){let{slug:e}=l(),t=ee(e??`index`);return!t||e===`index`?(0,$.jsx)(d,{to:`/docs`,replace:!0}):(0,$.jsx)(Fn,{page:t})}function Pn({text:e}){let[t,n]=(0,h.useState)(!1);return(0,h.useEffect)(()=>{if(!t)return;let e=setTimeout(()=>n(!1),1500);return()=>clearTimeout(e)},[t]),(0,$.jsx)(s,{icon:t?p:g,"aria-label":t?`Copied`:`Copy code`,variant:`tertiary`,size:`sm`,onClick:()=>{navigator.clipboard?.writeText(e).then(()=>n(!0),()=>void 0)}})}function Fn({page:e}){let t=c(),{pathname:n,hash:s}=m(),l=(0,h.useRef)(null),u=(0,h.useMemo)(()=>Ht(On[e.file]??`# ${e.title}\n\nThis page is missing.`,{images:kn}),[e]),[d,f]=(0,h.useState)([]);return(0,h.useLayoutEffect)(()=>{let e=l.current;if(!e)return;let t=[];e.querySelectorAll(`.pulse-code`).forEach(e=>{let n=e.querySelector(`code`)?.textContent??``;if(!e.querySelector(`.pulse-code-gutter`)){let t=document.createElement(`div`);t.className=`pulse-code-gutter`,t.setAttribute(`aria-hidden`,`true`),t.textContent=n.split(`
`).map((e,t)=>String(t+1)).join(`
`),e.prepend(t)}let r=e.querySelector(`.pulse-code-copy`);r||(r=document.createElement(`div`),r.className=`pulse-code-copy ${i}`,e.append(r)),t.push({host:r,text:n})}),f(t)},[u.html]),(0,h.useEffect)(()=>{let e=s?decodeURIComponent(s.slice(1)):``,t=e?document.getElementById(e):null;t?t.scrollIntoView({block:`start`}):(l.current?.closest(`.main`)?.scrollTo?.(0,0),window.scrollTo(0,0))},[e.slug,s]),(0,$.jsxs)(`div`,{className:`docs`,children:[(0,$.jsx)(`div`,{className:`docs-nav`,children:(0,$.jsx)(r,{tabPlacement:`vertical`,"aria-label":`Documentation pages`,items:jn,activeKey:Mn(e.slug),wrap:!1})}),(0,$.jsxs)(`div`,{className:`docs-reading`,ref:l,onClick:e=>{if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;let r=e.target.closest?.(`a`),i=r?.getAttribute(`href`);r&&i&&(/^[a-z][a-z0-9+.-]*:/i.test(i)||i.startsWith(`//`)?(e.preventDefault(),window.open(r.href,`_blank`,`noopener,noreferrer`)):(e.preventDefault(),t(i.startsWith(`#`)?`${n}${i}`:i)))},children:[(0,$.jsx)(o,{as:`article`,children:(0,$.jsx)(`div`,{dangerouslySetInnerHTML:{__html:u.html}},e.file)}),d.map((t,n)=>(0,_.createPortal)((0,$.jsx)(Pn,{text:t.text}),t.host,`copy-${e.slug}-${n}`))]}),(0,$.jsx)(`aside`,{className:`docs-toc`,children:(0,$.jsx)(a,{contentRef:l,startingLevel:2,endingLevel:3},e.slug)})]})}export{Nn as Docs,An as docPath,Mn as navKey};