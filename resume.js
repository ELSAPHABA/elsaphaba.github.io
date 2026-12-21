// Shared client-side PDF export. Read every card even when a filter is active.
(() => {
    'use strict';
    const $ = selector => document.querySelector(selector);
    const all = (selector,root=document) => Array.from(root.querySelectorAll(selector));
    const label = node => node?.textContent.trim() || '';
    const link = a => [label(a),a.href];
    function readResume() {
      const project = card => ({
        title:link(card.querySelector('h4 a')),
        date:label(card.querySelector('.date')),
        tags:all('h4 span',card).map(label),
        state:card.querySelector('.status').className,
        intro:label(card.querySelector('.overview p')),
        bullets:all('.overview li',card).map(label),
        stack:all('.stack li',card).map(label),
        links:all('a.readme, a.presentation, a.architecture',card).map(link)
      });
      const alias = label($('.identity h2'));
      return {
        alias,name:label($('.identity h3')) || alias,role:label($('.role')),github:$('.github').href,
        portfolio:$('.print-portfolio').href,
        contact:all('.contact div').map(row => [label(row.firstElementChild),label(row.lastElementChild),row.querySelector('a')?.href]),
        skills:all('.skills > div').map(row => [label(row.firstElementChild),Array.from(row.querySelectorAll('span'),label)]),
        records:all('.record').map(row => [label(row.querySelector('h3')), label(row.querySelector('p')), row.querySelector('.date')?.textContent]),
        groups:all('.project-group').map(group => ({
          name:label(group.querySelector('h3')),
          note:label(group.querySelector('small')),
          source:group.querySelector('small a')?.href,
          projects:all('article',group).map(project)
        })),
        languages:label($('.language-certs')),
        interests:all('.interest-list li').map(row => [label(row.querySelector('h3')),label(row.querySelector('p'))])
      };
    }

    // Standard Helvetica and Helvetica-Bold ASCII advances, in thousandths of an em.
    const widths = [
      [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584],
      [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584]
    ];
    // WinAnsi byte and advance for punctuation used alongside Latin text.
    const punctuation = {'’':[146,222,278], '·':[183,333,333], '–':[150,556,556]};
    function measure(text,size,bold=false) {
      let units = 0;
      for (const c of text) units += widths[+bold][c.charCodeAt(0)-32] ?? punctuation[c]?.[bold?2:1] ?? 1000;
      return units*size/1000;
    }
    function wrap(text,max,size,bold=false) {
      const lines = [];
      let line = '';
      // Keep Latin words and Hangul words together. Permit breaks between Japanese characters.
      for (const token of text.match(/[a-zA-Z0-9가-힣_./+#-]+|./gu) || []) {
        if (line && measure(line+token,size,bold)>max && !/^[、。・：）】」,.!?)]$/.test(token)) {
          lines.push(line.trimEnd());
          line = '';
        }
        if (measure(token,size,bold)>max) {
          for (const c of token) {
            if (measure(line+c,size,bold)>max) { lines.push(line); line=''; }
            line+=c;
          }
        } else if (line || token.trim()) line+=token;
      }
      if (line) lines.push(line.trimEnd());
      return lines;
    }
    function resumePDF(data) {
      const objects = ['','']; // Reserve catalog and page tree.
      const add = body => objects.push(body) + ' 0 R';
      const stream = body => add('<< /Length '+body.length+' >>\nstream\n'+body+'\nendstream');
      const hex = (num,len=2) => num.toString(16).padStart(len,'0');
      const literal = s => '('+s.replace(/[()\\]/g,'\\$&')+')';
      const glyphs = new Map(), subsets = [];
      const family = document.documentElement.lang === 'ja'
        ? '"Hiragino Sans","Yu Gothic","Meiryo","Noto Sans CJK JP"'
        : '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR"';
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 160;
      const ctx = canvas.getContext('2d',{willReadFrequently:true});

      // Type 3 uses single-byte codes. Limit each subset to 100 entries
      // so its ToUnicode mapping also fits a single beginbfchar block.
      function glyph(char) {
        if (glyphs.has(char)) return glyphs.get(char);
        if (glyphs.size % 100 === 0) subsets.push([]);
        const subset = subsets[subsets.length-1];
        const id = hex(subset.length+1);
        ctx.clearRect(0,0,160,160);
        ctx.font = '500 128px '+family+',sans-serif';
        ctx.fillText(char,16,128);
        const pixels = ctx.getImageData(0,0,160,160).data;
        let bits = '';
        for (let i=3; i<pixels.length; i+=32) {
          let byte = 0;
          for (let j=0; j<8; j++) byte = (byte<<1) | (pixels[i+4*j]>=128 ? 1 : 0);
          bits += hex(byte);
        }
        const ref = stream('1000 0 -125 -250 1125 1000 d1\nq 1250 0 0 1250 -125 -250 cm\n'+
          'BI /W 160 /H 160 /IM true /BPC 1 /D [1 0] /F /AHx ID\n'+bits+'>\nEI\nQ');
        const unicode = char.split('').map(c=>hex(c.charCodeAt(0),4)).join('');
        const entry = { id, ref, unicode, font:'K'+subsets.length };
        subset.push(entry);
        glyphs.set(char,entry);
        return entry;
      }
      function subsetFont(chars) {
        const map = stream('/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n'+
          '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n'+
          '/CMapName /Subset-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<00> <ff>\nendcodespacerange\n'+
          chars.length+' beginbfchar\n'+chars.map(g=>'<'+g.id+'> <'+g.unicode+'>').join('\n')+
          '\nendbfchar\nendcmap\nCMapName currentdict /CMap defineresource pop\nend end');
        return add('<< /Type /Font /Subtype /Type3 /FontBBox [-125 -250 1125 1000] /FontMatrix [.001 0 0 .001 0 0] '+
          '/CharProcs << '+chars.map(g=>'/g'+g.id+' '+g.ref).join(' ')+' >> /Encoding << /Type /Encoding /Differences [1 '+
          chars.map(g=>'/g'+g.id).join(' ')+'] >> /FirstChar 1 /LastChar '+chars.length+
          ' /Widths ['+chars.map(()=>1000).join(' ')+'] /Resources << >> /ToUnicode '+map+' >>');
      }
      const ink = '.06 .12 .22', gray = '.28 .35 .45', blue = '.09 .32 .78';
      const pages = [];
      let ops, annotations;
      function newPage() {
        ops = []; annotations = [];
        pages.push({ops,annotations});
      }
      function write(text,x,y,size=10,color=ink,bold=false,url) {
        const width = measure(text,size,bold);
        ops.push('BT '+color+' rg '+x+' '+(842-y)+' Td');
        for (const part of text.match(/[ -~]+|[^ -~]+/g) || []) {
          if (part.charCodeAt(0) > 126) {
            for (const c of part) {
              if (punctuation[c]) {
                ops.push((bold?'/B ':'/R ')+size+' Tf <'+hex(punctuation[c][0])+'> Tj');
                continue;
              }
              const g = glyph(c);
              ops.push('/'+g.font+' '+size+' Tf <'+g.id+'> Tj');
            }
          } else {
            ops.push((bold?'/B ':'/R ')+size+' Tf '+literal(part)+' Tj');
          }
        }
        ops.push('ET');
        if (url) {
          const box = [x-1,839-y,x+Math.ceil(width)+2,842-y+size].join(' ');
          annotations.push(add('<< /Type /Annot /Subtype /Link /Rect ['+box+'] /Border [0 0 0] /A << /S /URI /URI '+literal(url)+' >> >>'));
        }
        return width;
      }
      function heading(title,y) {
        write(title,42,y,15,ink,true);
        ops.push('.8 .85 .92 RG .65 w 42 '+(833-y)+' m 553 '+(833-y)+' l S');
      }
      newPage();
      ops.push(blue+' rg 42 802 32 3 re f');
      write(data.role.toUpperCase(),42,62,10,blue,true);
      if (data.alias === data.name) write(data.name,42,105,29);
      else {
        write(data.alias,42,93,25,ink,true);
        write(data.name,42,113,12,gray,true);
      }
      write(data.portfolio.replace('https://',''),42,137,11,blue,true,data.portfolio);
      write(data.github.replace('https://',''),42,154,10,gray,false,data.github);
      data.contact.forEach(([key,value,url],i) => {
        write(key,327,71+i*24,9.5,gray);
        write(value,394,71+i*24,10,ink,false,url);
      });
      heading(label($('#skills h2')),193);
      data.skills.forEach(([category,names],i) => {
        const y = 224+i*22+(i>3 ? 17 : 0);
        write(category,42,y,Math.min(10,125/measure(category,1,true)),gray,true);
        if (i===3) {
          write(names[0],174,y,10);
          write(names.slice(1).join('   /   '),174,y+17,10);
        } else write(names.join('   /   '),174,y,10);
      });
      heading(label($('#certificate h2')),413);
      write(data.records[0][0],42,444,10.5,gray,true);
      write(data.records[0][1],174,444,10.5);
      write(data.languages,42,462,9,gray);
      heading(label($('#education h2')),501);
      data.records.slice(1).forEach(([name,detail,period],i) => {
        const y = 532+39*i;
        write(name,42,y,10,ink,true);
        write(period,42,y+14,9,gray);
        write(detail,174,y,10);
      });
      heading(label($('#interests h2')),626);
      data.interests.forEach(([name,detail],i) => {
        const y = 659+i*33;
        write(name,42,y,10,gray,true);
        wrap(detail,376,9.8).forEach((line,j)=>write(line,174,y+j*13,9.8));
      });

      // Measure the actual wrapped lines first, then paginate whole projects.
      function layout(project,size) {
        const leading = size*1.4;
        const lines = [];
        let y = 35;
        function paragraph(text,indent,bold,bullet=false) {
          for (const line of wrap(text,501-indent,size,bold)) {
            lines.push({line,indent,y,bold,bullet});
            bullet = false;
            y += leading;
          }
        }
        paragraph(project.intro,0,true);
        y+=3;
        project.bullets.forEach(text=>paragraph(text,12,false,true));
        const stack = project.stack.join('   /   ');
        const linkWidth = project.links.reduce((w,[text])=>w+measure(text,8.6,true)+12,0);
        const separate = measure(stack,8.8)+linkWidth>511;
        return {project,size,lines,stack,linkWidth,separate,baseline:y+5,height:y+18+(separate?14:0)};
      }
      function drawCard(card,top) {
        const {project:p,size,lines,stack,linkWidth,separate,baseline} = card;
        const stateColor = p.state.includes('running') ? '.04 .41 .25' : p.state.includes('progress') ? blue : gray;
        write(p.title[0],42,top+13,13,blue,true,p.title[1]);
        const meta = p.date+'    /    '+p.tags.join('    /    ');
        write(meta,553-measure(meta,9),top+13,9,stateColor);
        for (const row of lines) {
          if (row.bullet) ops.push(blue+' rg 44 '+(845-top-row.y)+' 2.5 2.5 re f');
          write(row.line,42+row.indent,top+row.y,size,ink,row.bold);
        }
        write(stack,42,top+baseline,8.8,gray);
        let x = 565-linkWidth;
        for (const [title,url] of p.links) {
          x+=write(title,x,top+baseline+(separate?14:0),8.6,blue,true,url)+12;
        }
      }
      // Leave a clear margin above the footer on every A4 page.
      const available = 696;
      const height = cards => cards.reduce((h,c)=>h+c.height+14,-14);
      function projectPages(group,projects) {
        let cards;
        for (const size of [10.5,10,9.5,9]) {
          cards = projects.map(p=>layout(p,size));
          if (height(cards)<=available) break;
        }
        if (height(cards)>available && projects.length>1) {
          const mid = Math.ceil(projects.length/2);
          projectPages(group,projects.slice(0,mid));
          projectPages(group,projects.slice(mid));
          return;
        }
        if (height(cards)>available) throw new Error('Project exceeds one page');
        newPage();
        heading(label($('#projects h2')),53);
        write(group.name,42,86,12,blue,true);
        if (group.note) write(group.note,553-measure(group.note,9),86,9,gray,false,group.source);
        const gap = 14+Math.min(42,(available-height(cards))/Math.max(1,cards.length-1));
        let top = 103;
        for (const [i,card] of cards.entries()) {
          if (i) ops.push('.83 .87 .93 RG .6 w 42 '+(842-top+gap/2)+' m 553 '+(842-top+gap/2)+' l S');
          drawCard(card,top);
          top+=card.height+gap;
        }
      }
      data.groups.forEach(group=>projectPages(group,group.projects));

      const number = n=>String(n).padStart(2,'0');
      pages.forEach((page,i)=>{
        ({ops,annotations} = page);
        ops.push('.83 .87 .93 RG .6 w 42 37 m 553 37 l S');
        write('elsaphaba.github.io',42,821,8.5,gray,false,'https://elsaphaba.github.io/');
        write(number(i+1)+'   /   '+number(pages.length),514,821,8.5,gray);
      });
      const regular = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
      const bold = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
      const fonts = '/R '+regular+' /B '+bold+' '+subsets.map((chars,i)=>'/K'+(i+1)+' '+subsetFont(chars)).join(' ');
      const refs = pages.map(page=>{
        const content = stream(page.ops.join('\n'));
        return add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << '+fonts+
          ' >> >> /Contents '+content+' /Annots ['+page.annotations.join(' ')+'] >>');
      });
      objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
      objects[1] = '<< /Type /Pages /Count '+refs.length+' /Kids ['+refs.join(' ')+'] >>';
      let pdf = '%PDF-1.4\n';
      const offsets = ['0000000000 65535 f '];
      objects.forEach((obj,i) => {
        offsets.push(String(pdf.length).padStart(10,'0')+' 00000 n ');
        pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';
      });
      const xref = pdf.length;
      pdf+='xref\n0 '+offsets.length+'\n'+offsets.join('\n')+'\ntrailer\n<< /Size '+offsets.length+
        ' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
      return new Blob([pdf], {type:'application/pdf'});
    }
    $('#pdf').addEventListener('click', () => {
      try {
        const data = readResume();
        const a = document.createElement('a');
        a.href = URL.createObjectURL(resumePDF(data));
        const suffix = { ko:'포토폴리오', ja:'ポートフォリオ', en:'Portfolio' }[document.documentElement.lang];
        a.download = data.name.replace(/ /g,'_')+'_'+suffix+'.pdf';
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href),60000);
      } catch (error) {
        console.error(error);
        window.print();
      }
    });
})();
