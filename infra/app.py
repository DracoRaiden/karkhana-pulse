#!/usr/bin/env python3
"""AWS CDK App Entrypoint for Karkhana Pulse (`ap-southeast-2`)."""

from __future__ import annotations

import os

import aws_cdk as cdk

from stacks.karkhana_core_stack import KarkhanaCoreStack

app = cdk.App()

account = os.environ.get("CDK_DEFAULT_ACCOUNT", "589269987623")
region = os.environ.get("CDK_DEFAULT_REGION", "ap-southeast-2")
stage_env = app.node.try_get_context("stage") or "dev"

KarkhanaCoreStack(
    app,
    f"KarkhanaPulseCore-{stage_env}",
    stage_env=stage_env,
    env=cdk.Environment(account=account, region=region),
    description="Karkhana Pulse Phase 1 Core Serverless Stack (S3, DDB+Streams, WS /live, Upload API, HITL SFN)",
)

app.synth()
