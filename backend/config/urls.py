"""
URL configuration for config project.
"""
from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import path, include
from quiz.views import home_view, redoc_view
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

urlpatterns = [
    path('', home_view, name='home'),
    path('admin/', admin.site.urls),
    path('', include('quiz.urls')),
    path('', include('catalog.urls')),
    path('api/auth/', include('accounts.urls')),
    path('', include('orders.urls')),
    path('api/schema/', SpectacularAPIView.as_view(), name='schema'),
    path('api/docs/', SpectacularSwaggerView.as_view(url_name='schema', template_name='quiz/swagger.html'), name='swagger-ui'),
    path('api/redoc/', redoc_view, name='redoc'),
]

# Serve uploaded media in development; static() returns [] when DEBUG is off.
urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
