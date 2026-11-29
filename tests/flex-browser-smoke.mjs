import assert from "node:assert/strict";
import { chromium } from "playwright";
const origin="http://127.0.0.1:3000";
const browser=await chromium.launch({headless:true});
try {
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 // No calls to external media, cloud, avatar or paid provider hosts in this test.
 await context.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 const page=await context.newPage();
 const runtimeErrors=[];
 page.on("pageerror",error=>runtimeErrors.push(error.message));
 await page.goto(origin+"/v2",{waitUntil:"domcontentloaded"});
 await page.getByRole("heading",{name:"Interactive training"}).waitFor({timeout:30000});
 await page.getByLabel("How do you feel?").selectOption("ready");
 await page.getByLabel("Today's focus").selectOption("martial arts");
 await page.getByRole("button",{name:"Select suggested workout"}).click();
 await page.getByRole("button",{name:"Workout reviewed",exact:true}).click();
 // The local response uses saved daily plan, and external providers are disabled.
 await page.getByLabel("Ask Flex",{exact:true}).fill("What should I eat today?");
 await page.getByRole("button",{name:"Ask Flex",exact:true}).click();
 await page.getByTestId("flex-conversation-reply").getByText(/food entries|nutrition|protein/i).last().waitFor({timeout:30000});
 const config=await page.request.get(origin+"/api/public/live-flex-config");
 assert.equal((await config.json()).provider,"none");
 await page.getByRole("link",{name:"Nutrition log",exact:true}).click();
 await page.getByRole("heading",{name:"Nutrition",exact:true}).waitFor({timeout:30000});
 await page.getByText("Flex meal planner",{exact:true}).click();
 await page.getByLabel("Meals per day").selectOption("6");
 await page.getByText("Evening meal",{exact:true}).waitFor();
 await page.reload({waitUntil:"domcontentloaded"});
 await page.getByText("Flex meal planner",{exact:true}).click();
 assert.equal(await page.getByLabel("Meals per day").inputValue(),"6");
 assert.deepEqual(runtimeErrors,[]);
 console.log("Mobile browser smoke passed: daily plan, review, coaching reply, cost gate, direct nutrition navigation and saved meal preferences.");
}finally{await browser.close();}
