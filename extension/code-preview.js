// Highlight source as text nodes only; uploaded HTML/JS is never executed.
const extensions=new Set('c h cc cpp cxx hpp cs css scss sass less html htm xml svg js mjs cjs jsx ts tsx py pyw tex latex sty cls bib json jsonc yaml yml sh bash zsh fish java kt kts swift m mm rs go rb php sql r lua pl pm scala dart vue svelte make cmake toml ini conf dockerfile ipynb'.split(' '));
export function isCodeFile(name=''){const base=name.split('/').at(-1).toLowerCase();return extensions.has(base.split('.').at(-1))||['makefile','dockerfile'].includes(base);}
const keywords=new Set('alignas alignof and as asm assert async await auto begin bool boolean break case catch char class const constexpr continue def default defer del delete do double elif else elseif end enum except export extends extern false final finally float fn for foreach from func function global goto if implements import in include inline instanceof int interface internal is lambda let long match module namespace native new nil None nonlocal not null nullptr object of operator or override package pass private protected public raise readonly register repeat require return self short signed sizeof static string struct super switch synchronized template then this throw throws trait true try type typedef typename typeof union unsigned until use using val var virtual void volatile when where while with yield abstract synchronized'.split(' '));
function grammar(extension){
 if(['tex','latex','sty','cls','bib'].includes(extension))return /(?<comment>%[^\r\n]*)|(?<command>\\(?:[a-zA-Z@]+\*?|[^a-zA-Z\r\n]))|(?<math>\$\$?|\\\[|\\\])|(?<punct>[{}\[\]&_^])|(?<number>\b\d+(?:\.\d+)?\b)/g;
 if(['html','htm','xml','svg','vue','svelte'].includes(extension))return /(?<comment><!--[\s\S]*?-->)|(?<string>"[^"\r\n]*"|'[^'\r\n]*')|(?<tag><\/?[\w:.-]+|\/?\s*>)|(?<attribute>[\w:.-]+(?=\s*=))|(?<entity>&(?:#\d+|#x[\da-f]+|\w+);)/gi;
 if(['css','scss','sass','less'].includes(extension))return /(?<comment>\/\*[\s\S]*?\*\/)|(?<string>"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*')|(?<attribute>[-\w]+(?=\s*:))|(?<number>#[\da-f]{3,8}\b|\b\d+(?:\.\d+)?(?:px|em|rem|vh|vw|s|ms|%)?)|(?<command>@[\w-]+)|(?<selector>[.#][\w-]+)|(?<punct>[{}:;(),])/gi;
 const hashComments=['py','pyw','sh','bash','zsh','fish','rb','r','yaml','yml','toml','ini','conf','make','cmake'].includes(extension);
 const comments=hashComments?'#[^\\r\\n]*|//[^\\r\\n]*|/\\*[\\s\\S]*?\\*/':'//[^\\r\\n]*|/\\*[\\s\\S]*?\\*/';
 return new RegExp('(?<comment>'+comments+')|(?<string>"""[\\s\\S]*?"""|\'\'\'[\\s\\S]*?\'\'\'|"(?:\\\\[\\s\\S]|[^"\\\\])*"|\'(?:\\\\[\\s\\S]|[^\'\\\\])*\'|`(?:\\\\[\\s\\S]|[^`\\\\])*`)|(?<number>\\b(?:0x[\\da-f]+|\\d+(?:\\.\\d+)?(?:e[+-]?\\d+)?)\\b)|(?<identifier>[a-zA-Z_$][\\w$]*)|(?<punct>[{}\\[\\]();,:])','gi');
}
export function highlightedCode(source,name){
 const pre=document.createElement('pre');pre.className='attachment-markdown-code attachment-source-code';const code=document.createElement('code');pre.append(code);
 const extension=name.split('.').at(-1).toLowerCase(),tokens=grammar(extension);let position=0;
 for(const match of source.matchAll(tokens)){
  code.append(document.createTextNode(source.slice(position,match.index)));position=match.index+match[0].length;
  let kind=Object.keys(match.groups).find(key=>match.groups[key]!==undefined);
  if(kind==='identifier')kind=keywords.has(match[0])?'keyword':/^\s*\(/.test(source.slice(position))?'function':null;
  if(kind){const token=document.createElement('span');token.className='syntax-'+kind;token.textContent=match[0];code.append(token);}else code.append(document.createTextNode(match[0]));
 }
 code.append(document.createTextNode(source.slice(position)));return pre;
}
