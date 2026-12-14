/* Deliberate admin action; never writes catalog changes on page load. */
document.addEventListener('sx:ready',function(){
 var button=document.getElementById('importCatalogUpdate');if(!button)return;
 button.onclick=async function(){
  var min=prompt('Minimum accepted card value in US dollars for the four supplied physical rates:');if(min===null)return;
  var max=prompt('Maximum accepted card value in US dollars:');if(max===null)return;
  min=Number(min);max=Number(max);
  if(!Number.isFinite(min)||!Number.isFinite(max)||min<=0||max<min){SX.toast('Invalid range','Enter a positive minimum and maximum.','error');return;}
  if(!confirm('Add the nine named card brands and publish these US physical rates: Sephora ₦1,185; Nordstrom ₦784; Nike ₦686; eBay ₦460 per $1, for $'+min+'–$'+max+'? Existing matching rates will NOT be overwritten. Macy’s, Sephora e-code and unverified rates will remain unpublished.'))return;
  button.disabled=true;
  try{
   var brands=await SX.api.allBrands(),rates=await SX.api.allRates();
   for(var source of window.SX_CATALOG_UPDATE.brands){
    var b=brands.find(function(x){return x.id===source.id||x.slug===source.slug||x.name.toLowerCase()===source.name.toLowerCase();});
    if(!b){var payload=Object.assign({},source);delete payload.id;b=await SX.api.createBrand(payload);brands.push(b);}
    for(var supplied of window.SX_CATALOG_UPDATE.rates.filter(function(x){return x.brandId===source.id;})){
     if(rates.some(function(x){return x.brandId===b.id&&x.country==='US'&&x.cardType===supplied.cardType;}))continue;
     var created=await SX.api.createRate(Object.assign({},supplied,{brandId:b.id,minUsd:min,maxUsd:max,isActive:true}));rates.push(created);
    }
   }
   SX.toast('Catalog updated','Supplied physical rates published. Unverified rates were not added.','success');location.reload();
  }catch(err){SX.toast('Import incomplete',err.message+' You can retry; existing entries are skipped.','error',10000);}finally{button.disabled=false;}
 };
});
