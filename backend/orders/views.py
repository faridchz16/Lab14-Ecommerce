from django.db.models import Prefetch
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import mixins, status, viewsets
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .models import Order, OrderItem
from .serializers import OrderSerializer
from .services import InsufficientStock, place_order


class OrderPagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = 'page_size'
    max_page_size = 50


class OrderViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    viewsets.GenericViewSet,
):
    """
    Orders of the logged-in user: list, detail and create.
    Another user's order is simply not in the queryset, so it answers 404.
    """

    serializer_class = OrderSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = OrderPagination

    def get_queryset(self):
        # drf-spectacular builds the schema without a real user.
        if getattr(self, 'swagger_fake_view', False):
            return Order.objects.none()
        return (
            Order.objects.filter(user=self.request.user)
            .prefetch_related(
                Prefetch('items', queryset=OrderItem.objects.select_related('product').order_by('id'))
            )
            .order_by('-created_at', '-id')
        )

    @extend_schema(
        responses={
            201: OrderSerializer,
            400: OpenApiResponse(description='Datos inválidos'),
            409: OpenApiResponse(description='Existencias insuficientes; no se crea nada'),
        }
    )
    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        lines = [(item['product'].pk, item['quantity']) for item in serializer.validated_data['items']]
        try:
            order = place_order(request.user, lines)
        except InsufficientStock as error:
            return Response(
                {
                    'detail': 'No hay existencias suficientes para completar el pedido.',
                    'items': error.problems,
                },
                status=status.HTTP_409_CONFLICT,
            )
        # Read it again with the prefetched lines for the response.
        order = self.get_queryset().get(pk=order.pk)
        return Response(self.get_serializer(order).data, status=status.HTTP_201_CREATED)
