import trash from 'trash';import fs from 'node:fs';fs.writeFileSync('bin me.txt','x');await trash('bin me.txt',{glob:false});console.log('exists after',fs.existsSync('bin me.txt'));
