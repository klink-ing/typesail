import { chromium } from "playwright-core";
const b = await chromium.launch(); const p = await b.newPage();
await p.goto("file://" + process.cwd() + "/page.html");
const r = await p.evaluate(() => {
  const g = (id, ...props) => { const cs = getComputedStyle(document.getElementById(id)); return id + ": " + props.map(k => cs[k]).join(" | "); };
  return [
    g("p1","fontWeight"), g("b1","fontWeight"), g("i1","fontStyle","fontWeight"), g("a1","textDecorationLine","textUnderlineOffset"), g("c1","fontSize","fontFamily"),
    g("p2","fontWeight"), g("b2","fontWeight"),
    g("h1","fontWeight","fontSize","letterSpacing"), g("b3","fontWeight"), g("i3","fontStyle"),
    g("lb","textTransform"), g("i4","fontStyle"),
    g("tb1","fontWeight"), g("tb2","fontWeight"), g("leak","fontWeight"), g("leak2","fontWeight"), g("ti","fontStyle"),
    g("ph1","fontWeight","fontSize"), g("pb","fontWeight"), g("ppb","fontWeight"), g("t4b","fontWeight","fontSize","letterSpacing"),
    g("rov","fontSize"), g("rovh","fontSize","fontWeight"), g("rovp","fontSize"), g("rarbh","fontSize"),
    g("nonh","fontSize"), g("nonul","listStyleType"), g("reh","fontSize"),
  ];
});
console.log(r.join("\n")); await b.close();
