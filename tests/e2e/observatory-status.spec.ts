// The status ribbon under the curve: why the line stops where it stops.
import {readFileSync} from "node:fs";
import {test,expect,type Page} from "@playwright/test";
import {buildPanel} from "../../lib/data/panel-core.mjs";
import {continuous} from "./timeline";
import {blockExternal} from "./helpers";
import {setHistoryStart} from "./history-filter";

const panel=buildPanel(readFileSync("public/data/visa_panel_long.csv","utf8"));

async function openSeries(page:Page,country:string,category:string,en=false){
  await page.goto(en?"/en/":"/");
  const root=page.locator('figure[data-vb-full="false"]');
  await expect(root.locator("[data-vb-observation]")).not.toHaveText("—");
  await root.getByRole("button",{name:new RegExp(`\\(${country}\\)$`)}).click();
  await root.getByRole("combobox",{name:en?"Observatory category":"Categoría del observatorio",exact:true}).selectOption(category);
  return root;
}
const goTo=(root:Awaited<ReturnType<typeof openSeries>>,month:string,first="2001-12")=>
  root.getByRole("slider").fill(String((Number(month.slice(0,4))-Number(first.slice(0,4)))*12+Number(month.slice(5))-Number(first.slice(5))));

test("a month without a cutoff says why and how long the period lasted",async({page,context})=>{
  await blockExternal(context);
  const root=await openSeries(page,"MX","F2A");
  const caption=root.locator(".vb-readout-caption"),slider=root.getByRole("slider");
  await goTo(root,"2020-06");
  await expect(root.locator("[data-vb-observation]")).toHaveText("Current");
  await expect(caption).toHaveText("Sin fecha de corte · jul 2019–jul 2022 · 37 meses");
  await expect(slider).toHaveAttribute("aria-valuetext",/Current\. Sin fecha de corte · jul 2019–jul 2022 · 37 meses$/);
  await goTo(root,"2008-08");
  await expect(root.locator("[data-vb-observation]")).toHaveText("No disponible");
  await expect(caption).toHaveText("Categoría no autorizada · jul 2008–sep 2008 · 3 meses");
  await goTo(root,"2018-01");
  await expect(caption).toHaveText("Corte publicado · observación histórica");
  // A start month inside the period keeps the length of the whole period.
  await setHistoryStart(root,"2020-01");await slider.press("Home");
  await expect(caption).toHaveText("Sin fecha de corte · jul 2019–jul 2022 · 37 meses");
});

test("months the panel has no row for are reachable and never look like Current",async({page,context})=>{
  await blockExternal(context);
  const root=await openSeries(page,"IN","EB2",true);
  await goTo(root,"2003-03");
  await expect(root.locator("[data-vb-observation]")).toHaveText("No record");
  await expect(root.locator(".vb-readout-caption")).toHaveText("No record for this series · Dec 2002–Jun 2003 · 7 months");
  const rows=continuous(panel.rows.filter(r=>r.country==="india"&&r.category==="EB2"&&r.table==="FAD"));
  const missing=rows.filter(r=>r.status==="MISSING").length;
  await expect(root.locator('.vb-status-ribbon [data-status="missing"]')).toHaveCount(rows.filter((r,i)=>r.status==="MISSING"&&rows[i-1]?.status!=="MISSING").length);
  await expect(root.locator(".vb-status-legend li")).toHaveCount(4);
  await expect(root.locator("svg[role=img]")).toHaveAttribute("aria-label",new RegExp(`Months: .*${missing} without a record`));
  // July 2007 Current, August 2007 Unavailable: neighbours, neither covers the other.
  const boxes=await root.locator(".vb-status-ribbon > g > rect").evaluateAll(es=>es.map(e=>({x:Number(e.getAttribute("x")),w:Number(e.getAttribute("width"))})));
  boxes.forEach((b,i)=>{expect(b.w).toBeGreaterThan(0);if(i)expect(b.x).toBeCloseTo(boxes[i-1].x+boxes[i-1].w,5);});
});

test("an open period and a fully dated series",async({page,context})=>{
  await blockExternal(context);
  let root=await openSeries(page,"MX","EB1");
  await expect(root.locator("[data-vb-observation]")).toHaveText("Current");
  await expect(root.locator(".vb-readout-caption")).toHaveText(/^Sin fecha de corte · desde oct 2023 · \d+ meses hasta ahora$/);
  root=await openSeries(page,"MX","F4");
  await expect(root.locator(".vb-status-ribbon > g")).toHaveCount(1);
  await expect(root.locator(".vb-status-legend li")).toHaveText(["Fecha publicada (en la curva)"]);
});

for(const width of [320,360,1280])test(`the ribbon and its legend fit at ${width}`,async({page,context})=>{
  await blockExternal(context);await page.setViewportSize({width,height:900});
  for(const [country,category] of [["IN","EB2"],["RoW","EB2"],["MX","F2A"]] as const){
    const root=await openSeries(page,country,category);
    expect(await root.locator(".vb-status-legend").evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await root.screenshot({path:`e2e-screenshots/observatory-status-${country}-${category}-${width}.png`,animations:"disabled"});
  }
});
