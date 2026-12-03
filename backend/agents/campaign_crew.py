import json, sys, os, subprocess
from crewai import Agent, Task, Crew, Process
from crewai.tools import tool

@tool
def analyze_offer_tool(niche: str, offer_name: str) -> str:
    """Analyze a CPA offer and return strategy brief"""
    result = subprocess.run(
        ["/opt/warmup/venv/bin/python", "/opt/warmup/virtual_team_v4.py", niche, offer_name],
        capture_output=True, text=True, timeout=300
    )
    return result.stdout

@tool
def generate_campaign_tool(niche: str, offer_name: str) -> str:
    """Generate 10 cold emails for the campaign"""
    result = subprocess.run(
        ["/opt/warmup/launch_campaign.sh", niche, offer_name],
        capture_output=True, text=True, timeout=300
    )
    return result.stdout

@tool
def reporter_tool() -> str:
    """Run the Data Reporter and return performance dashboard"""
    result = subprocess.run(
        ["/opt/warmup/data_reporter.sh"], capture_output=True, text=True, timeout=30
    )
    return result.stdout

strategist = Agent(
    role="Chief Strategy Officer",
    goal="Analyze CPA offers and determine the best angle, audience, and modulation.",
    backstory="Trained in Jordan Carter Email CPA Mastery. 10+ years cold email CPA.",
    tools=[analyze_offer_tool],
    allow_delegation=True,
    verbose=True,
    max_iter=3
)

copywriter = Agent(
    role="Senior Copywriter",
    goal="Write short cold emails under 120 words using Story Matrix and neurochemical frameworks.",
    backstory="Master of Jordan Carter Story Matrix. Never writes over 120 words.",
    tools=[generate_campaign_tool],
    allow_delegation=False,
    verbose=True,
    max_iter=3
)

traffic_manager = Agent(
    role="Traffic Director",
    goal="Schedule email sequences with proper delays and respect send limits.",
    backstory="Expert in SMTP rotation, warm-up scheduling, deliverability.",
    allow_delegation=False,
    verbose=True,
    max_iter=2
)

analyst = Agent(
    role="Data Scientist",
    goal="Track campaign performance, calculate ROI, generate daily reports.",
    backstory="Statistical testing, Jordan Carter optimization waves, SCALE/PAUSE decisions.",
    tools=[reporter_tool],
    allow_delegation=False,
    verbose=True,
    max_iter=2
)

task_analyze = Task(
    description="Analyze CPA offer: {niche} - {offer}. Output: customer avatar, best angle, modulation, viability, 3 subject lines.",
    expected_output="Strategy brief with avatar, angle, modulation recommendation.",
    agent=strategist
)

task_generate = Task(
    description="Based on strategist analysis, generate 10 cold emails under 120 words each using Story Matrix. Save campaign.",
    expected_output="Confirmation of 10 emails generated.",
    agent=copywriter
)

task_schedule = Task(
    description="Schedule all emails with Day 0,2,5 delays. Confirm queue.",
    expected_output="Queue confirmation with number of emails.",
    agent=traffic_manager
)

task_report = Task(
    description="Generate today's performance report: opens, clicks, revenue, social capital scores.",
    expected_output="Formatted Telegram-ready report.",
    agent=analyst
)

campaign_crew = Crew(
    agents=[strategist, copywriter, traffic_manager, analyst],
    tasks=[task_analyze, task_generate, task_schedule, task_report],
    process=Process.sequential,
    verbose=True,
    memory=True
)

if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: python campaign_crew.py <niche> <offer>")
        sys.exit(1)
    niche = sys.argv[1]
    offer = sys.argv[2]
    print(f"Starting CrewAI for: {niche} - {offer}")
    result = campaign_crew.kickoff(inputs={"niche": niche, "offer": offer})
    print(f"Crew finished:\n{result}")
