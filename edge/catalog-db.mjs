import {shop} from "../../context.mjs";
export {isCatalog} from "./catalog-format";
export async function getCatalogRepository(){return shop().catalog;}
