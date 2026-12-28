// Installed by edge/build.mjs in the Worker copy of lib/.
import {shop,read,put} from "../../context.mjs";
import {newVerifier} from "./owner-password";
export {gmailAddress,checkPassword} from "./owner-password";

export function owner(){
  const value=read(shop().sql,"owner");
  if(!value) throw Error("Awaiting migration");
  return value;
}
export function getSessionSecret(){return shop().sessionKey;}
export function changePassword(account,password){
  const current=shop();
  const updated={...account, verifier:newVerifier(password), revision:account.revision+1};
  current.storage.transactionSync(()=>{
    if(owner().revision!==account.revision) throw Error("Account changed");
    put(current.sql,"owner",updated);
  });
  return updated;
}
