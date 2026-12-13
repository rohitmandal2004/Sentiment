"""Step 5: Template-Driven Food Delivery Insights & app_type Grouping."""

from backend.insights.food_insights import (
    build_food_delivery_insights,
    get_app_type,
    load_app_types,
)

__all__ = ["load_app_types", "get_app_type", "build_food_delivery_insights"]
