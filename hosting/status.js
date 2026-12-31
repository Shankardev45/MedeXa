const notice = document.createElement('aside')
notice.setAttribute('role','status')
notice.style.cssText='position:relative;z-index:10000;padding:8px 12px;text-align:center;background:#fff3d6;color:#613d05;font:14px/1.4 system-ui'
notice.textContent='MedeXa demo · Use fictional information only. Temporary storage. Upload limit 4 MB.'
document.body.prepend(notice)
fetch('/api/health').then(response=>{if(!response.ok)throw Error()}).catch(()=>{notice.textContent='Demo API unavailable. Please try again later. Do not enter personal information.'})
