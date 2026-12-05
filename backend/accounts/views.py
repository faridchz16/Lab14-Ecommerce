from django.contrib.auth import authenticate
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers, status
from rest_framework.authtoken.models import Token
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .serializers import LoginSerializer, UserSerializer

INVALID_CREDENTIALS = (
    'Usuario o contraseña incorrectos, o la cuenta está desactivada.'
)


class LoginView(APIView):
    permission_classes = [AllowAny]
    # No authentication on login: a stale token in the header must not
    # block a new login, and session CSRF checks do not apply here.
    authentication_classes = []

    @extend_schema(
        request=LoginSerializer,
        responses={
            200: inline_serializer(
                'LoginResponse', {'token': serializers.CharField(), 'user': UserSerializer()}
            )
        },
    )
    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        # ModelBackend returns None both for wrong credentials and for
        # inactive users; one message for both avoids revealing which.
        user = authenticate(
            request,
            username=serializer.validated_data['username'],
            password=serializer.validated_data['password'],
        )
        if user is None or not user.is_active:
            return Response({'detail': INVALID_CREDENTIALS}, status=status.HTTP_401_UNAUTHORIZED)

        token, _ = Token.objects.get_or_create(user=user)
        return Response({'token': token.key, 'user': UserSerializer(user).data})

    def get_authenticate_header(self, request):
        # Makes DRF keep the 401 status (it needs a WWW-Authenticate value).
        return 'Token'


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(request=None, responses={204: None})
    def post(self, request):
        Token.objects.filter(user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(responses=UserSerializer)
    def get(self, request):
        return Response(UserSerializer(request.user).data)
